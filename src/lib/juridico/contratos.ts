/**
 * Regras puras de contratos: fluxo (rascunho, revisão jurídica, aprovação, assinatura, vigência),
 * cronograma de parcelas em centavos, condição de ativação financeira e o que o aditivo e o
 * distrato fazem com as parcelas. Sem banco, para servidor, telas e testes.
 */
export type StatusContrato = "rascunho" | "em_revisao" | "revisado" | "aprovado" | "assinado" | "vigente" | "encerrado" | "distratado" | "cancelado";
export type Especie = "contrato" | "aditivo" | "distrato";
export type Condicao = "assinatura" | "inicio_vigencia" | "manual";

export const STATUS_CONTRATO: Record<StatusContrato, { nome: string; badge: string }> = {
  rascunho: { nome: "Rascunho", badge: "badge-muted" },
  em_revisao: { nome: "Em revisão jurídica", badge: "badge-atencao" },
  revisado: { nome: "Revisado, aguardando aprovação", badge: "badge-info" },
  aprovado: { nome: "Aprovado, aguardando assinatura", badge: "badge-info" },
  assinado: { nome: "Assinado", badge: "badge-ok" },
  vigente: { nome: "Vigente", badge: "badge-ok" },
  encerrado: { nome: "Encerrado", badge: "badge-muted" },
  distratado: { nome: "Distratado", badge: "badge-alerta" },
  cancelado: { nome: "Cancelado", badge: "badge-muted" },
};
export const ESPECIES: Record<Especie, string> = { contrato: "Contrato", aditivo: "Aditivo", distrato: "Distrato" };
export const CONDICOES: Record<Condicao, string> = {
  assinatura: "Na assinatura", inicio_vigencia: "Assinado e com a vigência iniciada", manual: "Manual, pelo financeiro",
};

export type AcaoContrato = "editar" | "enviar_revisao" | "devolver" | "revisar" | "aprovar" | "assinar" | "cancelar";
export const TRANSICOES_CONTRATO: Record<AcaoContrato, { de: StatusContrato[]; para: StatusContrato | null }> = {
  editar: { de: ["rascunho"], para: null },
  enviar_revisao: { de: ["rascunho"], para: "em_revisao" },
  devolver: { de: ["em_revisao", "revisado"], para: "rascunho" },
  revisar: { de: ["em_revisao"], para: "revisado" },
  aprovar: { de: ["revisado"], para: "aprovado" },
  assinar: { de: ["aprovado"], para: "assinado" },
  cancelar: { de: ["rascunho", "em_revisao", "revisado", "aprovado"], para: "cancelado" },
};

type U = { id: string; perfil: string };
/** Papéis: quem elabora, o jurídico revisa, a presidência aprova, jurídico/presidência registram a assinatura. */
export function podeAcaoContrato(acao: AcaoContrato, u: U, c: { status: StatusContrato; criado_por: string; versao_atual: number }, elabora: boolean): { ok: true } | { ok: false; motivo: string } {
  if (!TRANSICOES_CONTRATO[acao].de.includes(c.status)) return { ok: false, motivo: `Não é possível ${ROTULO_ACAO[acao]} um contrato ${STATUS_CONTRATO[c.status].nome.toLowerCase()}.` };
  const juridico = u.perfil === "juridico" || u.perfil === "admin";
  const diretoria = u.perfil === "presidencia" || u.perfil === "admin";
  switch (acao) {
    case "editar": case "enviar_revisao":
      if (!elabora) return { ok: false, motivo: "Seu perfil não elabora este tipo de contrato." };
      if (acao === "enviar_revisao" && c.versao_atual < 1) return { ok: false, motivo: "Gere a minuta antes de enviar para revisão." };
      return { ok: true };
    case "devolver": case "revisar":
      return juridico || (acao === "devolver" && diretoria) ? { ok: true } : { ok: false, motivo: "A revisão é do jurídico." };
    case "aprovar":
      if (!diretoria) return { ok: false, motivo: "A aprovação é da presidência." };
      if (c.criado_por === u.id) return { ok: false, motivo: "Quem elaborou não aprova o próprio contrato." };
      return { ok: true };
    case "assinar":
      return juridico || diretoria ? { ok: true } : { ok: false, motivo: "A assinatura é registrada pelo jurídico ou pela presidência." };
    case "cancelar":
      return elabora || juridico || diretoria ? { ok: true } : { ok: false, motivo: "Seu perfil não cancela este contrato." };
  }
}
export const ROTULO_ACAO: Record<AcaoContrato, string> = {
  editar: "alterar", enviar_revisao: "enviar para revisão", devolver: "devolver", revisar: "concluir a revisão de", aprovar: "aprovar", assinar: "registrar a assinatura de", cancelar: "cancelar",
};

/** Situação exibida: assinado vira vigente/encerrado pelas datas. */
export function situacaoVigencia(status: StatusContrato, inicio: string, fim: string | null, hoje: string): StatusContrato {
  if (status !== "assinado" && status !== "vigente") return status;
  if (fim && hoje > fim) return "encerrado";
  if (hoje >= inicio) return "vigente";
  return "assinado";
}

/** A condição de ativação financeira do tipo foi atendida? (manual só com o financeiro forçando). */
export function condicaoAtendida(cond: Condicao, status: StatusContrato, inicio: string, hoje: string, manual = false) {
  const assinado = status === "assinado" || status === "vigente";
  if (!assinado) return { ok: false, motivo: "O contrato ainda não foi assinado." };
  if (cond === "assinatura") return { ok: true, motivo: null };
  if (cond === "inicio_vigencia") return hoje >= inicio ? { ok: true, motivo: null } : { ok: false, motivo: `A ativação acontece no início da vigência (${br(inicio)}).` };
  return manual ? { ok: true, motivo: null } : { ok: false, motivo: "Este tipo de contrato é ativado manualmente pelo financeiro." };
}

// ---------------------------------------------------------------- parcelas

const cent = (v: number) => Math.round(Math.round(v * 1_000_000) / 10_000);
export function somarMesesIso(iso: string, meses: number) {
  const [a, m, d] = iso.split("-").map(Number);
  const alvo = new Date(Date.UTC(a, m - 1 + meses, 1));
  const ultimo = new Date(Date.UTC(alvo.getUTCFullYear(), alvo.getUTCMonth() + 1, 0)).getUTCDate();
  alvo.setUTCDate(Math.min(d, ultimo));
  return alvo.toISOString().slice(0, 10);
}

/** Cronograma: total dividido em centavos (a primeira parcela leva o resto), vencimentos a cada N meses. */
export function cronograma(total: number, qtd: number, primeiro: string, intervalo = 1) {
  const t = cent(total);
  if (!(t > 0)) throw new Error("O valor do contrato precisa ser maior que zero para gerar parcelas.");
  if (!Number.isInteger(qtd) || qtd < 1 || qtd > 360) throw new Error("Quantidade de parcelas inválida.");
  if (t < qtd) throw new Error("Valor pequeno demais para essa quantidade de parcelas.");
  const base = Math.floor(t / qtd), resto = t - base * qtd;
  return Array.from({ length: qtd }, (_, i) => ({ vencimento: somarMesesIso(primeiro, i * intervalo), valor: (base + (i === 0 ? resto : 0)) / 100 }));
}

export type ParcelaAtual = { id: string; numero: number; vencimento: string; valor: number; baixado: number };

/**
 * Aditivo: parcelas com pagamento (mesmo parcial) ficam como estão. "substituir_abertas" troca as
 * parcelas sem pagamento com vencimento a partir da data de efeito pelo novo cronograma;
 * "somar_novas" mantém todas e acrescenta o novo cronograma.
 */
export function planoAditivo(atuais: ParcelaAtual[], dataEfeito: string, novas: { vencimento: string; valor: number }[], regra: "substituir_abertas" | "somar_novas") {
  const remover = regra === "substituir_abertas" ? atuais.filter((p) => cent(p.baixado) === 0 && p.vencimento >= dataEfeito) : [];
  const ids = new Set(remover.map((p) => p.id));
  const manter = atuais.filter((p) => !ids.has(p.id));
  const total = (manter.reduce((a, p) => a + cent(p.valor), 0) + novas.reduce((a, p) => a + cent(p.valor), 0)) / 100;
  return { remover, manter, inserir: novas, total };
}

/** Distrato: tira as parcelas em aberto a partir da data de efeito; o que já tem pagamento fica. */
export function planoDistrato(atuais: ParcelaAtual[], dataEfeito: string) {
  const remover = atuais.filter((p) => cent(p.baixado) === 0 && p.vencimento >= dataEfeito);
  const ids = new Set(remover.map((p) => p.id));
  const manter = atuais.filter((p) => !ids.has(p.id));
  return { remover, manter, total: manter.reduce((a, p) => a + cent(p.valor), 0) / 100 };
}

// ---------------------------------------------------------------- campos do modelo de Word

/** Campos que os modelos de Word podem usar ({campo}). Os modelos do jurídico seguem esta lista. */
export const CAMPOS_MODELO: [string, string][] = [
  ["numero", "Número do contrato (CT-2026-0001)"], ["versao", "Versão da minuta"], ["situacao_documento", "Identificação do rascunho (ex.: MINUTA, RASCUNHO PARA REVISÃO)"],
  ["tipo", "Tipo de contrato"], ["especie", "Contrato, Aditivo ou Distrato"], ["contrato_inicial", "Número do contrato inicial (aditivo/distrato)"],
  ["clube_nome", "Razão social do clube"], ["clube_cnpj", "CNPJ do clube"], ["clube_papel", "Papel do clube (Locador, Patrocinado...)"],
  ["parte_nome", "Nome da parte principal"], ["parte_documento", "CPF/CNPJ da parte principal"], ["parte_papel", "Papel da parte principal"],
  ["#partes ... /partes", "Repetição de todas as partes: {nome}, {documento}, {papel}, {representante}, {endereco}"],
  ["objeto", "Objeto"], ["vigencia_inicio", "Início da vigência (dd/mm/aaaa)"], ["vigencia_fim", "Fim da vigência"], ["data_efeito", "Data de efeito (aditivo/distrato)"],
  ["valor_total", "Valor total (R$)"], ["valor_total_extenso", "Valor total por extenso"], ["parcelas_qtd", "Quantidade de parcelas"], ["valor_parcela", "Valor da parcela"],
  ["primeiro_vencimento", "Primeiro vencimento"], ["periodicidade", "Periodicidade (mensal, trimestral...)"], ["forma_pagamento", "Forma de pagamento"],
  ["reajuste", "Reajuste"], ["foro", "Foro"], ["clausulas_especificas", "Cláusulas específicas (texto livre)"],
  ["#anexos ... /anexos", "Repetição dos anexos: {nome}, {descricao}"], ["cidade", "Cidade da assinatura"], ["data_geracao", "Data de geração"],
];

export const PERIODICIDADE: Record<number, string> = { 1: "mensal", 2: "bimestral", 3: "trimestral", 6: "semestral", 12: "anual" };

const br = (iso: string | null) => (iso ? iso.split("-").reverse().join("/") : "");
export const dataBR = br;
export const moedaBR = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

// ---------------------------------------------------------------- valor por extenso

const UN = ["", "um", "dois", "três", "quatro", "cinco", "seis", "sete", "oito", "nove", "dez", "onze", "doze", "treze", "quatorze", "quinze", "dezesseis", "dezessete", "dezoito", "dezenove"];
const DZ = ["", "", "vinte", "trinta", "quarenta", "cinquenta", "sessenta", "setenta", "oitenta", "noventa"];
const CT = ["", "cento", "duzentos", "trezentos", "quatrocentos", "quinhentos", "seiscentos", "setecentos", "oitocentos", "novecentos"];
function ate999(n: number): string {
  if (n === 0) return "";
  if (n === 100) return "cem";
  const c = Math.floor(n / 100), r = n % 100;
  const partes: string[] = [];
  if (c) partes.push(CT[c]);
  if (r) partes.push(r < 20 ? UN[r] : DZ[Math.floor(r / 10)] + (r % 10 ? " e " + UN[r % 10] : ""));
  return partes.join(" e ");
}
function inteiro(n: number): string {
  if (n === 0) return "zero";
  const grupos: [number, string, string][] = [[1e9, "bilhão", "bilhões"], [1e6, "milhão", "milhões"], [1e3, "mil", "mil"]];
  const out: string[] = [];
  let resto = n;
  for (const [base, s, p] of grupos) {
    const q = Math.floor(resto / base);
    if (q) { out.push(base === 1e3 && q === 1 ? "mil" : `${ate999(q)} ${q === 1 ? s : p}`); resto %= base; }
  }
  if (resto) out.push(ate999(resto));
  // "e" antes da última parte quando ela é menor que 100 ou centena exata.
  if (out.length > 1 && (resto < 100 || resto % 100 === 0) && resto) out[out.length - 1] = "e " + out[out.length - 1];
  return out.join(" ").replace(/\s+/g, " ");
}
/** R$ por extenso: 1.250,50 -> "mil duzentos e cinquenta reais e cinquenta centavos". */
export function extenso(valor: number) {
  const c = cent(valor);
  const r = Math.floor(c / 100), ce = c % 100;
  const reais = r ? `${inteiro(r)} ${r === 1 ? "real" : (r % 1e6 === 0 ? "de reais" : "reais")}` : "";
  const cents = ce ? `${inteiro(ce)} ${ce === 1 ? "centavo" : "centavos"}` : "";
  return [reais, cents].filter(Boolean).join(" e ") || "zero real";
}
