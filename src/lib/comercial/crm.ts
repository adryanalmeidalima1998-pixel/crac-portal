/**
 * Regras puras do CRM comercial: etapas do funil, campos da planilha (com sinônimos de cabeçalho),
 * conversão e validação por linha, chave de deduplicação e o "o que muda" de cada atualização.
 * Reaproveita do importador do portal a leitura de valores em R$ e de datas (lib/finance/importacao).
 */
import { lerData, lerValor, normalizar } from "../finance/importacao";

export type Etapa = "prospeccao" | "contato" | "proposta" | "negociacao" | "contratado" | "perdido";
export const ETAPAS: Record<Etapa, { nome: string; badge: string; aberta: boolean }> = {
  prospeccao: { nome: "Prospecção", badge: "badge-muted", aberta: true },
  contato: { nome: "Primeiro contato", badge: "badge-info", aberta: true },
  proposta: { nome: "Proposta enviada", badge: "badge-info", aberta: true },
  negociacao: { nome: "Negociação", badge: "badge-atencao", aberta: true },
  contratado: { nome: "Contratado", badge: "badge-ok", aberta: false },
  perdido: { nome: "Perdido", badge: "badge-alerta", aberta: false },
};
export const ORDEM_ETAPAS = Object.keys(ETAPAS) as Etapa[];

const SIN_ETAPA: [RegExp, Etapa][] = [
  [/^(prospec|lead|mapead|frio|a contatar|novo)/, "prospeccao"],
  [/^(contat|reuniao|em contato|primeiro contato|apresentac)/, "contato"],
  [/^(propost|enviad|orcament)/, "proposta"],
  [/^(negocia|em negocia|ajust|contraproposta|aguardando assinatura|minuta)/, "negociacao"],
  [/^(contratad|fechad|ganh|assinad|vigente|ativo|renovad)/, "contratado"],
  [/^(perdid|recusad|declin|cancelad|sem interesse|nao)/, "perdido"],
];
/** Etapa a partir do texto da planilha ("Proposta enviada", "fechado", "NEGOCIAÇÃO"...). */
export function lerEtapa(v: unknown): Etapa | null {
  const s = normalizar(v);
  if (!s) return null;
  if ((ORDEM_ETAPAS as string[]).includes(s.replace(/ /g, "_"))) return s.replace(/ /g, "_") as Etapa;
  for (const [re, e] of SIN_ETAPA) if (re.test(s)) return e;
  return null;
}

export const CAMPOS_CRM = {
  patrocinador: { rotulo: "Patrocinador (empresa)", obrigatorio: true, sin: ["patrocinador", "empresa", "cliente", "razao social", "anunciante", "marca", "parceiro"] },
  documento: { rotulo: "CNPJ/CPF", obrigatorio: false, sin: ["cnpj", "cpf", "documento", "cnpj cpf"] },
  contato: { rotulo: "Contato", obrigatorio: false, sin: ["contato", "nome do contato", "responsavel na empresa", "decisor", "pessoa"] },
  email: { rotulo: "E-mail do contato", obrigatorio: false, sin: ["email", "e mail", "correio"] },
  telefone: { rotulo: "Telefone", obrigatorio: false, sin: ["telefone", "celular", "whatsapp", "fone", "tel"] },
  cota: { rotulo: "Cota", obrigatorio: false, sin: ["cota", "pacote", "plano", "propriedade", "categoria"] },
  etapa: { rotulo: "Etapa", obrigatorio: false, sin: ["etapa", "status", "fase", "situacao", "estagio"] },
  valor: { rotulo: "Valor (R$)", obrigatorio: false, sin: ["valor", "valor total", "investimento", "valor proposto", "valor r", "preco", "montante"] },
  responsavel: { rotulo: "Responsável (clube)", obrigatorio: false, sin: ["responsavel", "vendedor", "executivo", "dono", "gestor", "comercial"] },
  proximo_passo: { rotulo: "Próximo passo", obrigatorio: false, sin: ["proximo passo", "proxima acao", "acao", "follow up", "proximos passos"] },
  data_retorno: { rotulo: "Data de retorno", obrigatorio: false, sin: ["data de retorno", "retorno", "data retorno", "follow up em", "proximo contato", "prazo"] },
  contrapartidas: { rotulo: "Contrapartidas (separe com ;)", obrigatorio: false, sin: ["contrapartidas", "contrapartida", "entregas", "ativacoes", "exposicao"] },
  observacoes: { rotulo: "Observações", obrigatorio: false, sin: ["observacoes", "observacao", "obs", "comentarios", "notas"] },
  temporada: { rotulo: "Temporada (ano)", obrigatorio: false, sin: ["temporada", "ano", "season"] },
} as const;
export type CampoCrm = keyof typeof CAMPOS_CRM;
export type MapaCrm = Partial<Record<CampoCrm, number>>;

function pontos(cab: string, campo: CampoCrm) {
  const h = normalizar(cab);
  if (!h) return 0;
  let melhor = 0;
  for (const s of CAMPOS_CRM[campo].sin) {
    if (h === s) melhor = Math.max(melhor, 3);
    else if (h.startsWith(s) || h.endsWith(s)) melhor = Math.max(melhor, 2);
    else if (s.length > 3 && h.includes(s)) melhor = Math.max(melhor, 1);
  }
  return melhor;
}

/** Linha do cabeçalho: a que mais casa com os campos, entre as 15 primeiras. */
export function acharCabecalhoCrm(linhas: unknown[][]) {
  let melhor = 0, max = -1;
  for (let i = 0; i < Math.min(15, linhas.length); i++) {
    const p = (linhas[i] ?? []).reduce<number>((a, c) => a + ((Object.keys(CAMPOS_CRM) as CampoCrm[]).some((k) => pontos(String(c ?? ""), k) >= 2) ? 1 : 0), 0);
    if (p > max) { max = p; melhor = i; }
  }
  return melhor;
}

/** Sugere a coluna de cada campo pelo cabeçalho real. Cada coluna vai para um campo só. */
export function sugerirMapaCrm(cabecalho: unknown[]): MapaCrm {
  const cand: { campo: CampoCrm; col: number; p: number }[] = [];
  cabecalho.forEach((c, col) => (Object.keys(CAMPOS_CRM) as CampoCrm[]).forEach((campo) => { const p = pontos(String(c ?? ""), campo); if (p) cand.push({ campo, col, p }); }));
  cand.sort((a, b) => b.p - a.p || a.col - b.col);
  const mapa: MapaCrm = {};
  const usadas = new Set<number>();
  for (const c of cand) if (mapa[c.campo] === undefined && !usadas.has(c.col)) { mapa[c.campo] = c.col; usadas.add(c.col); }
  return mapa;
}

export type LinhaCrm = {
  patrocinador: string; documento: string | null; contato: string | null; email: string | null; telefone: string | null; cota: string | null;
  etapa: Etapa | null; valor: number | null; responsavel: string | null; proximo_passo: string | null; data_retorno: string | null;
  contrapartidas: string[]; observacoes: string | null; temporada: number;
};

const txt = (v: unknown, max: number) => {
  if (v === null || v === undefined) return null;
  const s = String(v).replace(/\s+/g, " ").trim();
  return s ? s.slice(0, max) : null;
};

/** Converte e valida uma linha. Células opcionais vazias ficam nulas (e não apagam o que já existe). */
export function converterLinhaCrm(row: unknown[], mapa: MapaCrm, temporadaPadrao: number): { ok: true; dados: LinhaCrm } | { ok: false; erros: string[] } {
  const v = (c: CampoCrm) => (mapa[c] === undefined ? null : row[mapa[c]!]);
  const erros: string[] = [];
  const patrocinador = txt(v("patrocinador"), 160);
  if (!patrocinador) erros.push("Sem patrocinador.");
  let documento: string | null = null;
  const docBruto = txt(v("documento"), 30);
  if (docBruto) {
    documento = docBruto.toUpperCase().replace(/[.\-/\s]/g, "");
    if (!/^([0-9]{11}|[A-Z0-9]{12}[0-9]{2})$/.test(documento)) erros.push("Formato de CNPJ/CPF inválido.");
  }
  let valor: number | null = null;
  const vb = v("valor");
  if (vb !== null && vb !== undefined && String(vb).trim() !== "") {
    valor = lerValor(vb);
    if (valor === null) erros.push(`Valor não reconhecido: ${String(vb)}.`);
    else if (valor < 0) erros.push("Valor negativo.");
  }
  let data_retorno: string | null = null;
  const db = v("data_retorno");
  if (db !== null && db !== undefined && String(db).trim() !== "") {
    data_retorno = lerData(db);
    if (!data_retorno) erros.push(`Data de retorno não reconhecida: ${String(db)}.`);
  }
  let etapa: Etapa | null = null;
  const eb = txt(v("etapa"), 60);
  if (eb) { etapa = lerEtapa(eb); if (!etapa) erros.push(`Etapa não reconhecida: ${eb}.`); }
  const email = txt(v("email"), 160);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) erros.push(`E-mail inválido: ${email}.`);
  let temporada = temporadaPadrao;
  const tb = txt(v("temporada"), 10);
  if (tb) { const n = Number(tb.replace(/\D/g, "")); if (n >= 2000 && n <= 2100) temporada = n; else erros.push(`Temporada inválida: ${tb}.`); }
  if (erros.length) return { ok: false, erros };
  return {
    ok: true,
    dados: {
      patrocinador: patrocinador!, documento, contato: txt(v("contato"), 120), email, telefone: txt(v("telefone"), 40), cota: txt(v("cota"), 80), etapa, valor,
      responsavel: txt(v("responsavel"), 120), proximo_passo: txt(v("proximo_passo"), 500), data_retorno,
      contrapartidas: (txt(v("contrapartidas"), 2000) ?? "").split(/[;\n]/).map((s) => s.trim()).filter((s) => s.length >= 2).map((s) => s.slice(0, 300)),
      observacoes: txt(v("observacoes"), 4000), temporada,
    },
  };
}

/** Empresa dentro do arquivo: pelo CNPJ/CPF, senão pelo nome normalizado (sem acento, caixa e pontuação). */
export const chaveEmpresa = (nome: string, documento: string | null) => (documento ? `doc:${documento}` : `nome:${normalizar(nome).replace(/\b(ltda|me|eireli|sa|s a|epp)\b/g, "").replace(/\s+/g, " ").trim()}`);

/** Chave de deduplicação da oportunidade: parceiro + cota + temporada. */
export const chaveOportunidade = (parceiroId: string, cota: string | null, temporada: number) => `${parceiroId}|${normalizar(cota) || "-"}|${temporada}`;

export type Snapshot = {
  etapa: Etapa; valor: number | null; contato_nome: string | null; contato_email: string | null; contato_telefone: string | null; responsavel_nome: string | null;
  proximo_passo: string | null; data_retorno: string | null; observacoes: string | null;
};
/** O que a linha muda na oportunidade. Célula vazia não apaga; etapa encerrada (contratado/perdido) não volta pela planilha. */
export function alteracoes(atual: Snapshot, l: LinhaCrm): Partial<Record<keyof Snapshot, [unknown, unknown]>> {
  const out: Partial<Record<keyof Snapshot, [unknown, unknown]>> = {};
  const novo: Partial<Snapshot> = {
    etapa: l.etapa ?? undefined, valor: l.valor ?? undefined, contato_nome: l.contato ?? undefined, contato_email: l.email ?? undefined, contato_telefone: l.telefone ?? undefined,
    responsavel_nome: l.responsavel ?? undefined, proximo_passo: l.proximo_passo ?? undefined, data_retorno: l.data_retorno ?? undefined, observacoes: l.observacoes ?? undefined,
  };
  if (novo.etapa && !ETAPAS[atual.etapa].aberta && novo.etapa !== atual.etapa) delete novo.etapa;
  for (const [k, val] of Object.entries(novo) as [keyof Snapshot, unknown][]) {
    if (val === undefined) continue;
    const a = atual[k];
    const igual = k === "valor" ? Math.round(Number(a ?? -1) * 100) === Math.round(Number(val) * 100) : a === val;
    if (!igual) out[k] = [a, val];
  }
  return out;
}

export const ROTULO_ALTERACAO: Record<keyof Snapshot, string> = {
  etapa: "Etapa", valor: "Valor", contato_nome: "Contato", contato_email: "E-mail", contato_telefone: "Telefone", responsavel_nome: "Responsável",
  proximo_passo: "Próximo passo", data_retorno: "Data de retorno", observacoes: "Observações",
};
