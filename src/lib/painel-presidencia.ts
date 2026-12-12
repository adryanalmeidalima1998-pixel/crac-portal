import { compararOrcamento, type Movimento } from "@/lib/finance/gerencial";

export type Orcado = { centro_custo_id: string; natureza_id: string; competencia: string; valor: number };

export const mesesDoPainel = (ano: number) => Array.from({ length: 12 }, (_, i) => `${ano}-${String(i + 1).padStart(2, "0")}`);
export function mesDoPainel(ano: number, mes: unknown, padrao: string) {
  return typeof mes === "string" && mesesDoPainel(ano).includes(mes) ? mes : padrao;
}

/** Competência para orçamento; pagamento/recebimento para caixa. Ausência de orçamento não é orçamento zero. */
export function financeiroDoPainel(ano: number, mes: string, orcados: Orcado[], movimentos: Movimento[], hoje: string) {
  const anoMov = movimentos.filter((m) => m.competencia.startsWith(`${ano}-`));
  const anoOrc = orcados.filter((o) => o.competencia.startsWith(`${ano}-`));
  const comparado = compararOrcamento(anoOrc, anoMov, (x) => x.competencia.slice(0, 7));
  const meses = mesesDoPainel(ano).map((m) => {
    const linha = comparado.find((x) => x.competencia.slice(0, 7) === m);
    const temOrc = anoOrc.some((o) => o.competencia.startsWith(m));
    return { mes: m, orcado: temOrc ? (linha?.orcado ?? 0) : null,
      comprometido: linha?.comprometido ?? 0, realizado: linha?.realizado ?? 0,
      saldo: temOrc ? (linha?.saldo ?? 0) : null };
  });
  const caixa = movimentos.filter((m) => m.estagio === "realizado" && m.data_fluxo?.startsWith(mes) && m.data_fluxo <= hoje);
  const soma = (tipo: Movimento["tipo"]) => Math.round(caixa.filter((m) => m.tipo === tipo).reduce((a, m) => a + m.valor, 0) * 100) / 100;
  return { meses, selecao: meses.find((m) => m.mes === mes)!, receitas: caixa.length ? soma("receita") : null, despesas: caixa.length ? soma("despesa") : null };
}
