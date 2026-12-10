/**
 * Regras puras do Financeiro gerencial (servem ao servidor, às telas e aos testes).
 *
 * Cada real de despesa está em um estágio só, do compromisso ao pagamento:
 *   pedido         pedido aprovado ou enviado, na parte que ainda não virou nota fiscal;
 *   sem_titulo     nota fiscal recebida sem título gerado (pendente da integração ou dispensada);
 *   titulo_aberto  saldo em aberto das parcelas dos títulos (a pagar ou a receber);
 *   previsto       lançamento previsto da planilha (carga inicial), sem título;
 *   realizado      baixa de título (pelo valor que saiu do caixa) ou lançamento realizado sem título.
 * Quando a nota chega, o pedido baixa pelo valor da nota; quando a parcela é baixada, o saldo do título baixa
 * pelo valor pago. Assim a soma dos estágios é o custo total, sem contar a mesma despesa duas vezes.
 */
export type Estagio = "pedido" | "sem_titulo" | "titulo_aberto" | "previsto" | "realizado";
export const ESTAGIOS: Record<Estagio, string> = {
  pedido: "Pedido de compra (a faturar)", sem_titulo: "Nota recebida sem título", titulo_aberto: "Título em aberto",
  previsto: "Previsto da planilha", realizado: "Realizado (pago ou recebido)",
};
export const COMPROMETIDO: Estagio[] = ["pedido", "sem_titulo", "titulo_aberto", "previsto"];

export type Movimento = {
  estagio: Estagio; tipo: "despesa" | "receita";
  origem_tipo: "pedido" | "documento_fiscal" | "titulo" | "baixa" | "lancamento"; origem_id: string; origem_numero: string; descricao: string;
  entidade_id: string | null; centro_custo_id: string | null; natureza_id: string | null;
  competencia: string; /* AAAA-MM-01 */ data_fluxo: string | null; /* vencimento (aberto) ou pagamento (realizado) */ valor: number;
  href: string | null;
};

const cent = (v: number) => Math.round(v * 100);

/** Reparte um valor em centavos pelos pesos (rateio), sem perder centavo: o resto vai para os maiores pesos. */
export function ratear(valor: number, pesos: { chave: string; peso: number }[]): { chave: string; valor: number }[] {
  const total = pesos.reduce((a, p) => a + Math.max(0, p.peso), 0);
  if (!pesos.length || total <= 0) return [];
  const c = cent(valor);
  const base = pesos.map((p) => ({ chave: p.chave, bruto: (c * Math.max(0, p.peso)) / total }));
  const out = base.map((b) => ({ chave: b.chave, c: Math.floor(b.bruto), resto: b.bruto - Math.floor(b.bruto) }));
  let falta = c - out.reduce((a, o) => a + o.c, 0);
  for (const o of [...out].sort((a, b) => b.resto - a.resto || a.chave.localeCompare(b.chave))) { if (falta <= 0) break; o.c++; falta--; }
  return out.map((o) => ({ chave: o.chave, valor: o.c / 100 }));
}

export type LinhaOrcamento = {
  centro_custo_id: string | null; natureza_id: string | null; competencia: string;
  orcado: number; pedido: number; sem_titulo: number; titulo_aberto: number; previsto: number; realizado: number;
  comprometido: number; total: number; saldo: number; uso_pct: number | null;
};
/**
 * Previsto (orçado) x comprometido x realizado por centro de custo, natureza e competência.
 * Só despesas; o saldo é orçado - comprometido - realizado.
 */
export function compararOrcamento(orcado: { centro_custo_id: string; natureza_id: string; competencia: string; valor: number }[], movs: Movimento[], chave: (x: { centro_custo_id: string | null; natureza_id: string | null; competencia: string }) => string) {
  const m = new Map<string, LinhaOrcamento>();
  const pega = (x: { centro_custo_id: string | null; natureza_id: string | null; competencia: string }) => {
    const k = chave(x);
    let l = m.get(k);
    if (!l) { l = { centro_custo_id: x.centro_custo_id, natureza_id: x.natureza_id, competencia: x.competencia, orcado: 0, pedido: 0, sem_titulo: 0, titulo_aberto: 0, previsto: 0, realizado: 0, comprometido: 0, total: 0, saldo: 0, uso_pct: null }; m.set(k, l); }
    return l;
  };
  for (const o of orcado) pega(o).orcado = (cent(pega(o).orcado) + cent(o.valor)) / 100;
  for (const v of movs) if (v.tipo === "despesa") { const l = pega(v); l[v.estagio] = (cent(l[v.estagio]) + cent(v.valor)) / 100; }
  for (const l of m.values()) {
    l.comprometido = (cent(l.pedido) + cent(l.sem_titulo) + cent(l.titulo_aberto) + cent(l.previsto)) / 100;
    l.total = (cent(l.comprometido) + cent(l.realizado)) / 100;
    l.saldo = (cent(l.orcado) - cent(l.total)) / 100;
    l.uso_pct = l.orcado > 0 ? Math.round((l.total / l.orcado) * 1000) / 10 : null;
  }
  return [...m.values()];
}

export type MesFluxo = { mes: string; entradas_real: number; saidas_real: number; entradas_prev: number; saidas_prev: number; saldo_real: number; saldo_projetado: number; vencido_receber: number; vencido_pagar: number };
/**
 * Fluxo de caixa mês a mês: realizado pela data de pagamento ou recebimento; previsto pelo vencimento das parcelas em
 * aberto e dos previstos da planilha. O que venceu e não foi pago entra no mês atual como "vencido" (não some do fluxo).
 */
export function fluxoMensal(movs: Movimento[], meses: string[], hoje: string, saldoInicial: number): MesFluxo[] {
  const mesAtual = hoje.slice(0, 7);
  const rows = new Map(meses.map((m) => [m, { mes: m, entradas_real: 0, saidas_real: 0, entradas_prev: 0, saidas_prev: 0, saldo_real: 0, saldo_projetado: 0, vencido_receber: 0, vencido_pagar: 0 }]));
  for (const v of movs) {
    if (!v.data_fluxo) continue;
    if (v.estagio === "realizado") {
      const r = rows.get(v.data_fluxo.slice(0, 7));
      if (!r) continue;
      if (v.tipo === "receita") r.entradas_real += cent(v.valor); else r.saidas_real += cent(v.valor);
    } else if (v.estagio === "titulo_aberto" || v.estagio === "previsto") {
      const venc = v.data_fluxo.slice(0, 7);
      const vencido = v.data_fluxo < hoje;
      const r = rows.get(vencido && venc < mesAtual ? mesAtual : venc);
      if (!r) continue;
      if (v.tipo === "receita") { r.entradas_prev += cent(v.valor); if (vencido) r.vencido_receber += cent(v.valor); }
      else { r.saidas_prev += cent(v.valor); if (vencido) r.vencido_pagar += cent(v.valor); }
    }
  }
  let real = cent(saldoInicial), proj = cent(saldoInicial);
  return meses.map((m) => {
    const r = rows.get(m)!;
    real += r.entradas_real - r.saidas_real;
    proj += r.entradas_real - r.saidas_real + r.entradas_prev - r.saidas_prev;
    return { mes: m, entradas_real: r.entradas_real / 100, saidas_real: r.saidas_real / 100, entradas_prev: r.entradas_prev / 100, saidas_prev: r.saidas_prev / 100,
      saldo_real: real / 100, saldo_projetado: proj / 100, vencido_receber: r.vencido_receber / 100, vencido_pagar: r.vencido_pagar / 100 };
  });
}

// ---------------------------------------------------------------- extrato bancário

export type LinhaExtrato = { data: string; valor: number; descricao: string; identificador: string };

/** OFX (SGML ou XML), como os bancos exportam: STMTTRN com DTPOSTED, TRNAMT, FITID e MEMO/NAME. */
export function lerOfx(texto: string): LinhaExtrato[] | { erro: string } {
  if (!/<OFX>/i.test(texto)) return { erro: "O arquivo não parece um OFX (falta a marca <OFX>)." };
  const blocos = texto.split(/<STMTTRN>/i).slice(1);
  const tag = (b: string, t: string) => b.match(new RegExp(`<${t}>([^<\\r\\n]*)`, "i"))?.[1]?.trim() ?? "";
  const linhas: LinhaExtrato[] = [];
  for (const b of blocos) {
    const dt = tag(b, "DTPOSTED");
    const valor = Number(tag(b, "TRNAMT").replace(",", "."));
    const id = tag(b, "FITID");
    if (!/^\d{8}/.test(dt) || !Number.isFinite(valor) || !valor) continue;
    const desc = (tag(b, "MEMO") || tag(b, "NAME") || "Lançamento do extrato").slice(0, 300);
    const data = `${dt.slice(0, 4)}-${dt.slice(4, 6)}-${dt.slice(6, 8)}`;
    linhas.push({ data, valor: Math.round(valor * 100) / 100, descricao: desc, identificador: (id || `${data}|${valor}|${desc}`).slice(0, 120) });
  }
  if (!linhas.length) return { erro: "Nenhum lançamento encontrado no OFX." };
  return linhas;
}

/** CSV simples: data (DD/MM/AAAA ou AAAA-MM-DD), descrição e valor (negativo é débito); ; ou , como separador. */
export function lerCsvExtrato(texto: string): LinhaExtrato[] | { erro: string } {
  const ls = texto.replace(/^﻿/, "").replace(/\r\n?/g, "\n").split("\n").filter((l) => l.trim());
  if (ls.length < 2) return { erro: "Extrato vazio." };
  const sep = ls[0].split(";").length > ls[0].split(",").length ? ";" : ",";
  const h = ls[0].split(sep).map((x) => x.trim().toLowerCase().replace(/"/g, ""));
  const iData = h.findIndex((x) => x.startsWith("data")), iDesc = h.findIndex((x) => /hist|descr|lan/.test(x)), iValor = h.findIndex((x) => x.startsWith("valor"));
  if (iData < 0 || iValor < 0) return { erro: "O CSV precisa das colunas Data e Valor (e de preferência Descrição ou Histórico)." };
  const num = (s: string) => { let t = s.replace(/[R$\s"]/g, ""); if (t.includes(",") && t.includes(".")) t = t.replace(/\./g, "").replace(",", "."); else t = t.replace(",", "."); return Number(t); };
  const out: LinhaExtrato[] = [];
  const vistos = new Map<string, number>();
  for (const l of ls.slice(1)) {
    const c = l.split(sep).map((x) => x.trim().replace(/^"|"$/g, ""));
    const d = c[iData] ?? "";
    const m = d.match(/^(\d{2})\/(\d{2})\/(\d{4})$/) ?? null;
    const data = m ? `${m[3]}-${m[2]}-${m[1]}` : /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null;
    const valor = num(c[iValor] ?? "");
    if (!data || !Number.isFinite(valor) || !valor) continue;
    const descricao = ((iDesc >= 0 ? c[iDesc] : "") || "Lançamento do extrato").slice(0, 300);
    const base = `${data}|${valor.toFixed(2)}|${descricao}`;
    const n = (vistos.get(base) ?? 0) + 1;
    vistos.set(base, n);
    out.push({ data, valor: Math.round(valor * 100) / 100, descricao, identificador: `csv:${base}#${n}`.slice(0, 120) });
  }
  if (!out.length) return { erro: "Nenhuma linha com data e valor válidos." };
  return out;
}

const dias = (a: string, b: string) => Math.abs((Date.parse(`${a}T12:00:00Z`) - Date.parse(`${b}T12:00:00Z`)) / 86400000);
/**
 * Sugestão automática: mesmo valor (crédito com receita, débito com despesa) e data até 3 dias de distância;
 * só quando há um único candidato. Ambiguidade fica para a conciliação manual.
 */
export function sugerirConciliacao(extrato: { id: string; data: string; valor: number }[], lancamentos: { id: string; data: string; valor: number; tipo: "receita" | "despesa" }[]) {
  const usados = new Set<string>();
  const pares: { linha: string; lancamento: string }[] = [];
  for (const e of extrato) {
    const cands = lancamentos.filter((l) => !usados.has(l.id) && cent(l.tipo === "receita" ? l.valor : -l.valor) === cent(e.valor) && dias(l.data, e.data) <= 3);
    if (cands.length !== 1) continue;
    const outros = extrato.filter((x) => x.id !== e.id && cent(x.valor) === cent(e.valor) && dias(x.data, cands[0].data) <= 3);
    if (outros.length) continue;
    usados.add(cands[0].id);
    pares.push({ linha: e.id, lancamento: cands[0].id });
  }
  return pares;
}
