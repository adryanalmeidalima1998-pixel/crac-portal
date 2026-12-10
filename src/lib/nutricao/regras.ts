/**
 * Regras puras da Nutrição e da Cozinha (sem banco): conversão de unidades das fichas, necessidade por ingrediente,
 * sugestão de abastecimento (cozinha, almoxarifado, compra) e indicadores de hidratação e composição corporal.
 * Quantidades em milésimos inteiros para não acumular erro de ponto flutuante.
 */
const mil = (v: number) => Math.round(v * 1000);
const de = (m: number) => m / 1000;

export const PUBLICOS: Record<string, string> = {
  profissional: "Elenco profissional", base: "Categorias de base", comissao: "Comissão técnica", funcionarios: "Funcionários", geral: "Geral",
};
export const REFEICOES: Record<string, string> = {
  cafe: "Café da manhã", almoco: "Almoço", lanche: "Lanche", jantar: "Jantar", ceia: "Ceia", pre_treino: "Pré-treino", pos_treino: "Pós-treino",
};
export const ORDEM_REFEICOES = ["cafe", "pre_treino", "almoco", "lanche", "pos_treino", "jantar", "ceia"];
export const CATEGORIAS_FICHA: Record<string, string> = {
  prato_principal: "Prato principal", guarnicao: "Guarnição", acompanhamento: "Acompanhamento", salada: "Salada", sobremesa: "Sobremesa",
  bebida: "Bebida", lanche: "Lanche", outro: "Outro",
};
export const STATUS_CARDAPIO: Record<string, { nome: string; badge: string }> = {
  rascunho: { nome: "Rascunho", badge: "badge-muted" }, publicado: { nome: "Publicado", badge: "badge-ok" }, cancelado: { nome: "Cancelado", badge: "badge-muted" },
};
export const OBJETIVOS: Record<string, string> = {
  manutencao: "Manutenção", ganho_massa: "Ganho de massa", reducao_gordura: "Redução de gordura", recuperacao: "Recuperação", outro: "Outro",
};

// ---------------------------------------------------------------- unidades

const GRUPOS: Record<string, { grupo: string; fator: number }> = {
  kg: { grupo: "massa", fator: 1000 }, g: { grupo: "massa", fator: 1 },
  l: { grupo: "volume", fator: 1000 }, lt: { grupo: "volume", fator: 1000 }, ml: { grupo: "volume", fator: 1 },
};
const norm = (u: string) => u.trim().toLowerCase().replace(/\.$/, "");

/** Converte a quantidade da ficha para a unidade do item do Estoque (g para kg, ml para l; mesma unidade passa direto). */
export function converter(qtd: number, deUnidade: string, paraUnidade: string): number {
  const a = norm(deUnidade), b = norm(paraUnidade);
  if (a === b) return qtd;
  const x = GRUPOS[a], y = GRUPOS[b];
  if (!x || !y || x.grupo !== y.grupo) throw new Error(`Unidade "${deUnidade}" não converte para "${paraUnidade}" (unidade do item no Estoque).`);
  return de(Math.round(mil(qtd) * x.fator / y.fator));
}
export const unidadesCompativeis = (deUnidade: string, paraUnidade: string) => { try { converter(1, deUnidade, paraUnidade); return true; } catch { return false; } };

/** Necessidade de um ingrediente: quantidade da ficha x porções planejadas / rendimento, na unidade do item (arredonda para cima no milésimo). */
export function necessidade(qtdFicha: number, unidadeFicha: string, unidadeItem: string, rendimento: number, porcoes: number) {
  if (!(rendimento > 0)) throw new Error("Rendimento da ficha precisa ser maior que zero.");
  const base = converter(qtdFicha, unidadeFicha, unidadeItem);
  return de(Math.ceil(mil(base) * porcoes / rendimento - 1e-9));
}

// ---------------------------------------------------------------- abastecimento

/**
 * Do cardápio ao Estoque: primeiro o saldo da cozinha; o que faltar vem do almoxarifado (transferência) se houver
 * disponível; e só o restante vira compra, descontando o que já está em requisição para o mesmo dia.
 */
export function abastecimento(o: { necessidade: number; cozinha: number; almoxarifado: number; emCompra?: number }) {
  const n = mil(o.necessidade), coz = Math.max(0, mil(o.cozinha)), alm = Math.max(0, mil(o.almoxarifado)), ec = Math.max(0, mil(o.emCompra ?? 0));
  const falta = Math.max(0, n - coz);
  const transferir = Math.min(falta, alm);
  const comprar = Math.max(0, falta - transferir - ec);
  return { necessidade: de(n), falta_cozinha: de(falta), transferir: de(transferir), em_compra: de(Math.min(ec, Math.max(0, falta - transferir))), comprar: de(comprar),
    situacao: falta === 0 ? "ok" as const : comprar > 0 ? "comprar" as const : transferir > 0 ? "transferir" as const : "aguardando_compra" as const };
}

/** Confirmação do preparo: consumo real e perda são baixas separadas; a soma não pode passar do saldo da cozinha. */
export function conferirProducao(itens: { item: string; consumo: number; perda: number; saldo: number; unidade: string }[]) {
  for (const i of itens) {
    if (mil(i.consumo) < 0 || mil(i.perda) < 0) return `${i.item}: quantidade negativa.`;
    if (mil(i.consumo) + mil(i.perda) > mil(i.saldo))
      return `${i.item}: consumo + perda (${de(mil(i.consumo) + mil(i.perda)).toLocaleString("pt-BR")} ${i.unidade}) passa do saldo da cozinha (${i.saldo.toLocaleString("pt-BR")} ${i.unidade}). Abasteça antes de confirmar.`;
  }
  if (!itens.some((i) => mil(i.consumo) > 0 || mil(i.perda) > 0)) return "Informe o consumo real de ao menos um ingrediente.";
  return null;
}

// ---------------------------------------------------------------- acompanhamento

/** Hidratação: perda de massa (%), balanço e taxa de sudorese (L/h), com a faixa usual de atenção. */
export function hidratacao(h: { peso_pre_kg: number; peso_pos_kg: number; ingestao_ml: number; urina_ml: number; duracao_min: number }) {
  // Em gramas inteiras, para 80,0 - 79,4 dar 600 g (e não 599,99...).
  const perdaG = Math.round(h.peso_pre_kg * 1000) - Math.round(h.peso_pos_kg * 1000);
  const perdaKg = perdaG / 1000;
  const perdaPct = Math.round((perdaG * 1000) / Math.round(h.peso_pre_kg * 1000)) / 10;
  const suorL = perdaKg + h.ingestao_ml / 1000 - h.urina_ml / 1000;
  const taxa = Math.round((suorL / (h.duracao_min / 60)) * 100) / 100;
  // Reposição sugerida: 150% do peso perdido.
  const repor = Math.max(0, Math.round(perdaG * 1.5));
  const faixa = perdaPct > 2 ? "alerta" as const : perdaPct > 1 ? "atencao" as const : "ok" as const;
  return { perda_kg: Math.round(perdaKg * 100) / 100, perda_pct: perdaPct, taxa_sudorese_lh: taxa, repor_ml: repor, faixa };
}
export const imc = (pesoKg: number | null, estaturaCm: number | null) =>
  pesoKg && estaturaCm ? Math.round((pesoKg / (estaturaCm / 100) ** 2) * 10) / 10 : null;
