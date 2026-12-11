import "server-only";
import { serieTemporada } from "@/lib/folha/indicadores";
import { foiCorrigido, PARAMETROS_PADRAO, temErroTotal, totaisPlano } from "@/lib/folha/planilha";
import { baseIndicadores, detalheMes, plano, resumoMeses } from "../folha/consultas";

const ym = /^\d{4}-\d{2}$/;

export function geradoEm() {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }).format(new Date());
}

/** Série do período pedido (de/até em AAAA-MM). Sem período, usa todos os meses. */
export async function dadosExecutivo(de?: string | null, ate?: string | null) {
  const ano = de && ym.test(de) && ate?.slice(0, 4) === de.slice(0, 4) ? Number(de.slice(0, 4)) : undefined;
  const [{ itens, entradas }, resumos, pl] = await Promise.all([
    baseIndicadores(ano), resumoMeses(ano), ano ? plano(ano) : { itens: [], bicho: [] },
  ]);
  const dentro = (c: string) => (!de || !ym.test(de) || c >= de) && (!ate || !ym.test(ate) || c <= ate);
  const serie = serieTemporada(itens.filter((x) => dentro(x.competencia)), entradas.filter((e) => dentro(e.competencia)));
  const erros = resumos.filter((m) => dentro(m.competencia) && temErroTotal(m.avisos)).map((m) => ({ competencia: m.competencia, avisos: m.avisos.filter(foiCorrigido) }));
  const totais = pl.itens.length ? totaisPlano(pl.itens, PARAMETROS_PADRAO) : null;
  return { serie, erros, plano: pl, totais };
}

export async function dadosMes(mes: string) {
  if (!ym.test(mes)) return null;
  const [{ itens, entradas }, det] = await Promise.all([baseIndicadores(), detalheMes(mes)]);
  if (!det) return null;
  // Série até o mês, para comparar com o anterior.
  const serie = serieTemporada(itens.filter((x) => x.competencia <= mes), entradas.filter((e) => e.competencia <= mes));
  const atual = serie.meses.find((m) => m.competencia === mes);
  if (!atual) return null;
  const anterior = serie.meses[serie.meses.indexOf(atual) - 1] ?? null;
  return { atual, anterior, detalhe: det };
}

export async function dadosPlanejamento(ano: number) {
  const [pl, { itens, entradas }] = await Promise.all([plano(ano), baseIndicadores(ano)]);
  if (!pl.itens.length) return null;
  const serie = serieTemporada(itens, entradas);
  return { plano: pl, totais: totaisPlano(pl.itens, PARAMETROS_PADRAO), parametros: PARAMETROS_PADRAO, serie };
}
