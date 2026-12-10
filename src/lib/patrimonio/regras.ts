/**
 * Regras puras da CRAC Propriedades e dos bens (sem banco): rótulos, situação de documentos e locações,
 * transições das ordens de manutenção e a apuração do custo pela origem financeira.
 */

export const CATEGORIAS_IMOVEL: Record<string, string> = {
  estadio: "Estádio", centro_treinamento: "Centro de treinamento", sede: "Sede", alojamento: "Alojamento", loja: "Loja", sala: "Sala",
  campo: "Campo", estacionamento: "Estacionamento", terreno: "Terreno", outro: "Outro",
};
export const VINCULOS: Record<string, string> = {
  proprio: "Próprio", locado_de_terceiro: "Locado de terceiro", cedido: "Cedido", comodato: "Comodato",
};
export const SITUACOES_IMOVEL: Record<string, { nome: string; badge: string }> = {
  em_uso: { nome: "Em uso", badge: "badge-ok" }, disponivel: { nome: "Disponível", badge: "badge-info" }, em_reforma: { nome: "Em reforma", badge: "badge-atencao" },
  interditado: { nome: "Interditado", badge: "badge-alerta" }, desativado: { nome: "Desativado", badge: "badge-muted" },
};
export const TIPOS_DOCUMENTO: Record<string, string> = {
  escritura: "Escritura", matricula: "Matrícula do imóvel", iptu: "IPTU", alvara: "Alvará de funcionamento", avcb: "AVCB (bombeiros)", habite_se: "Habite-se",
  laudo: "Laudo técnico/estrutural", seguro: "Apólice de seguro", licenca_ambiental: "Licença ambiental", outro: "Outro",
};
export const CATEGORIAS_BEM: Record<string, string> = {
  mobiliario: "Mobiliário", academia: "Academia", eletronico: "Eletrônico", informatica: "Informática", veiculo: "Veículo", campo: "Material de campo",
  cozinha: "Cozinha", medico: "Equipamento médico", outro: "Outro",
};
export const SITUACOES_BEM: Record<string, { nome: string; badge: string }> = {
  em_uso: { nome: "Em uso", badge: "badge-ok" }, em_manutencao: { nome: "Em manutenção", badge: "badge-atencao" }, guardado: { nome: "Guardado", badge: "badge-muted" },
  baixado: { nome: "Baixado", badge: "badge-muted" },
};
export const ORGANIZACOES: Record<string, string> = {
  a_confirmar: "A confirmar pelo clube", operacao_interna: "Operação interna do clube", entidade_propria: "Entidade própria (pessoa jurídica separada)",
};

// ---------------------------------------------------------------- locação

export type Papel = "locador" | "locatario";
/** Tipo de contrato do Jurídico para cada papel do clube na locação. */
export const TIPO_DO_PAPEL: Record<Papel, string> = { locador: "locacao", locatario: "locacao_locatario" };
export const papelDoTipo = (codigo: string): Papel | null => (codigo === "locacao" ? "locador" : codigo === "locacao_locatario" ? "locatario" : null);
/** Locador recebe o aluguel; locatário paga. */
export const direcaoDoPapel = (p: Papel): "receber" | "pagar" => (p === "locador" ? "receber" : "pagar");
export const PAPEIS: Record<Papel, { nome: string; direcao: string }> = {
  locador: { nome: "Clube locador", direcao: "a receber" }, locatario: { nome: "Clube locatário", direcao: "a pagar" },
};

const dias = (de: string, ate: string) => Math.round((Date.parse(`${ate}T12:00:00Z`) - Date.parse(`${de}T12:00:00Z`)) / 86400000);

export type AlertaVigencia = "vencida" | "vence_em_breve" | "vigente" | "a_iniciar" | "indeterminada";
/** Situação da vigência de uma locação (contrato assinado), para o painel. */
export function alertaLocacao(inicio: string, fim: string | null, hoje: string, diasAlerta: number): { alerta: AlertaVigencia; dias: number | null } {
  if (inicio > hoje) return { alerta: "a_iniciar", dias: dias(hoje, inicio) };
  if (!fim) return { alerta: "indeterminada", dias: null };
  const d = dias(hoje, fim);
  if (d < 0) return { alerta: "vencida", dias: d };
  return { alerta: d <= diasAlerta ? "vence_em_breve" : "vigente", dias: d };
}

// ---------------------------------------------------------------- documentos

export type SituacaoDocumento = "vencido" | "vence_em_breve" | "valido" | "sem_validade" | "substituido";
export function situacaoDocumento(validade: string | null, hoje: string, diasAlerta: number, substituido = false): { situacao: SituacaoDocumento; dias: number | null } {
  if (substituido) return { situacao: "substituido", dias: null };
  if (!validade) return { situacao: "sem_validade", dias: null };
  const d = dias(hoje, validade);
  if (d < 0) return { situacao: "vencido", dias: d };
  return { situacao: d <= diasAlerta ? "vence_em_breve" : "valido", dias: d };
}
export const SITUACAO_DOC: Record<SituacaoDocumento, { nome: string; badge: string }> = {
  vencido: { nome: "Vencido", badge: "badge-alerta" }, vence_em_breve: { nome: "Vence em breve", badge: "badge-atencao" }, valido: { nome: "Válido", badge: "badge-ok" },
  sem_validade: { nome: "Sem validade", badge: "badge-muted" }, substituido: { nome: "Substituído", badge: "badge-muted" },
};

// ---------------------------------------------------------------- manutenção

export type SituacaoManutencao = "aberta" | "em_andamento" | "aguardando_compra" | "concluida" | "cancelada";
export const SITUACOES_MANUTENCAO: Record<SituacaoManutencao, { nome: string; badge: string; aberta: boolean }> = {
  aberta: { nome: "Aberta", badge: "badge-info", aberta: true }, em_andamento: { nome: "Em andamento", badge: "badge-atencao", aberta: true },
  aguardando_compra: { nome: "Aguardando compra", badge: "badge-atencao", aberta: true }, concluida: { nome: "Concluída", badge: "badge-ok", aberta: false },
  cancelada: { nome: "Cancelada", badge: "badge-muted", aberta: false },
};
export const TIPOS_MANUTENCAO: Record<string, string> = { corretiva: "Corretiva", preventiva: "Preventiva", melhoria: "Melhoria" };

const TRANSICOES: Record<SituacaoManutencao, SituacaoManutencao[]> = {
  aberta: ["em_andamento", "aguardando_compra", "concluida", "cancelada"],
  em_andamento: ["aguardando_compra", "concluida", "cancelada"],
  aguardando_compra: ["em_andamento", "concluida", "cancelada"],
  concluida: ["em_andamento"], // reabrir com motivo
  cancelada: [],
};
export function podeMudarSituacao(de: SituacaoManutencao, para: SituacaoManutencao, o: { motivo?: string | null; solucao?: string | null; comprasAbertas?: number }) {
  if (de === para) return { ok: false, motivo: "A ordem já está nesta situação." };
  if (!TRANSICOES[de].includes(para)) return { ok: false, motivo: `Não é possível passar de "${SITUACOES_MANUTENCAO[de].nome}" para "${SITUACOES_MANUTENCAO[para].nome}".` };
  if (para === "cancelada" && (o.motivo ?? "").trim().length < 5) return { ok: false, motivo: "Explique o motivo do cancelamento." };
  if (para === "cancelada" && (o.comprasAbertas ?? 0) > 0) return { ok: false, motivo: "Há requisição de compra em andamento vinculada. Cancele a requisição ou conclua a compra antes." };
  if (para === "concluida" && (o.solucao ?? "").trim().length < 5) return { ok: false, motivo: "Descreva o que foi feito para concluir." };
  if (de === "concluida" && (o.motivo ?? "").trim().length < 5) return { ok: false, motivo: "Explique por que a ordem está sendo reaberta." };
  return { ok: true as const, motivo: null };
}
export const atrasada = (situacao: SituacaoManutencao, prazo: string, hoje: string) => SITUACOES_MANUTENCAO[situacao].aberta && prazo < hoje;

// ---------------------------------------------------------------- custo pela origem financeira

/** Uma linha recebida de pedido que veio de requisição da manutenção. Valores em reais. */
export type LinhaCusto = {
  pedido_item_id: string; pedido_status: string; qtd_pedido: number; valor_item_pedido: number;
  qtd_recebida: number | null;                 // nulo: linha do pedido ainda sem recebimento
  titulo_situacao: string | null;              // gerado | pendente | dispensado
  titulo_valor: number | null; titulo_baixado: number | null; titulo_cancelado: boolean;
};
const c = (v: number) => Math.round(v * 100);

/**
 * Previsto (informado na ordem), comprometido (pedidos aprovados ou enviados), efetivo (o que foi recebido com
 * documento fiscal, na proporção do item no pedido) e pago (a parte do título já baixada). Tudo em centavos inteiros.
 */
export function apurarCusto(previsto: number, linhas: LinhaCusto[]) {
  let comprometido = 0, efetivo = 0, pago = 0, semTitulo = 0;
  const contados = new Set<string>();
  for (const l of linhas) {
    if (!["aprovado", "enviado"].includes(l.pedido_status)) continue;
    if (!contados.has(l.pedido_item_id)) { contados.add(l.pedido_item_id); comprometido += c(l.valor_item_pedido); }
    if (l.qtd_recebida == null || !(l.qtd_pedido > 0)) continue;
    // Valor do recebido: quantidade recebida x valor total do item / quantidade pedida (centavos, arredondado).
    const valor = Number((BigInt(c(l.valor_item_pedido)) * BigInt(Math.round(l.qtd_recebida * 1000)) * 2n + BigInt(Math.round(l.qtd_pedido * 1000))) / (BigInt(Math.round(l.qtd_pedido * 1000)) * 2n));
    efetivo += valor;
    if (l.titulo_situacao !== "gerado" || l.titulo_cancelado || !l.titulo_valor) { semTitulo += valor; continue; }
    const frac = Math.min(1, (l.titulo_baixado ?? 0) / l.titulo_valor);
    pago += Math.round(valor * frac);
  }
  const p = c(previsto);
  return {
    previsto: p / 100, comprometido: comprometido / 100, efetivo: efetivo / 100, pago: pago / 100, sem_titulo: semTitulo / 100,
    desvio: (efetivo - p) / 100, desvio_pct: p > 0 ? Math.round(((efetivo - p) / p) * 1000) / 10 : null,
  };
}
