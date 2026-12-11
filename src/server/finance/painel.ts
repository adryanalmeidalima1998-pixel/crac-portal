import "server-only";
import { query } from "../db";

/**
 * Conceitos usados no portal:
 * - Caixa (realizado): o que entrou ou saiu de fato, pela data do pagamento.
 * - Competência: a que mês a receita ou a despesa pertence, pagas ou não.
 * - Previsto: lançamento ainda não pago/recebido; "em atraso" se o vencimento já passou.
 * Cancelados nunca entram nas contas.
 */

export type Filtro = { de: string; ate: string; centro: string | null };
export type Regime = "caixa" | "competencia";

const n = (v: unknown) => Number(v ?? 0);
const centroSql = (p: number) => `($${p}::uuid IS NULL OR l.centro_custo_id = $${p}::uuid)`;

export async function indicadores(f: Filtro) {
  const [r] = await query(
    `SELECT
       COALESCE(SUM(valor) FILTER (WHERE situacao='realizado' AND tipo='receita' AND pagamento BETWEEN $1 AND $2),0) rec_caixa,
       COALESCE(SUM(valor) FILTER (WHERE situacao='realizado' AND tipo='despesa' AND pagamento BETWEEN $1 AND $2),0) desp_caixa,
       COALESCE(SUM(valor) FILTER (WHERE situacao<>'cancelado' AND tipo='receita' AND competencia BETWEEN $1 AND $2),0) rec_comp,
       COALESCE(SUM(valor) FILTER (WHERE situacao<>'cancelado' AND tipo='despesa' AND competencia BETWEEN $1 AND $2),0) desp_comp,
       COALESCE(SUM(valor) FILTER (WHERE situacao='previsto' AND tipo='despesa' AND vencimento BETWEEN current_date AND current_date + 30),0) pagar_30,
       COALESCE(SUM(valor) FILTER (WHERE situacao='previsto' AND tipo='receita' AND vencimento BETWEEN current_date AND current_date + 30),0) receber_30,
       COALESCE(SUM(valor) FILTER (WHERE situacao='previsto' AND tipo='despesa' AND vencimento < current_date),0) pagar_atraso,
       COALESCE(SUM(valor) FILTER (WHERE situacao='previsto' AND tipo='receita' AND vencimento < current_date),0) receber_atraso,
       COUNT(*) FILTER (WHERE situacao='previsto' AND tipo='despesa' AND vencimento < current_date) qtd_pagar_atraso,
       COUNT(*) FILTER (WHERE situacao='previsto' AND tipo='receita' AND vencimento < current_date) qtd_receber_atraso
     FROM lancamentos l WHERE ${centroSql(3)}`,
    [f.de, f.ate, f.centro],
  );
  const [s] = await query(
    `SELECT (SELECT COALESCE(SUM(saldo_inicial),0) FROM contas WHERE ativo)
       + COALESCE(SUM(CASE WHEN tipo='receita' THEN valor ELSE -valor END) FILTER (WHERE situacao='realizado' AND pagamento <= current_date),0) AS saldo
     FROM lancamentos`,
  );
  return {
    recCaixa: n(r.rec_caixa), despCaixa: n(r.desp_caixa),
    recComp: n(r.rec_comp), despComp: n(r.desp_comp),
    pagar30: n(r.pagar_30), receber30: n(r.receber_30),
    pagarAtraso: n(r.pagar_atraso), receberAtraso: n(r.receber_atraso),
    qtdPagarAtraso: n(r.qtd_pagar_atraso), qtdReceberAtraso: n(r.qtd_receber_atraso),
    saldo: n(s.saldo),
  };
}

/** Receitas e despesas mês a mês no período. */
export async function mensal(f: Filtro, regime: Regime) {
  const data = regime === "caixa" ? "pagamento" : "competencia";
  const cond = regime === "caixa" ? "situacao='realizado'" : "situacao<>'cancelado'";
  const rows = await query(
    `WITH meses AS (SELECT generate_series(date_trunc('month',$1::date), date_trunc('month',$2::date), '1 month')::date AS mes)
     SELECT to_char(m.mes,'YYYY-MM') mes,
       COALESCE(SUM(l.valor) FILTER (WHERE l.tipo='receita'),0) receitas,
       COALESCE(SUM(l.valor) FILTER (WHERE l.tipo='despesa'),0) despesas
     FROM meses m LEFT JOIN lancamentos l ON date_trunc('month', l.${data}) = m.mes AND l.${cond} AND l.${data} BETWEEN $1 AND $2 AND ${centroSql(3)}
     GROUP BY m.mes ORDER BY m.mes`,
    [f.de, f.ate, f.centro],
  );
  return rows.map((r) => ({ mes: String(r.mes), receitas: n(r.receitas), despesas: n(r.despesas), resultado: n(r.receitas) - n(r.despesas) }));
}

/**
 * Fluxo de caixa por mês: realizado até hoje e previsto (pelo vencimento) daí em diante,
 * com o saldo acumulado partindo do saldo de caixa no início do período.
 */
export async function fluxo(f: Filtro) {
  const [ini] = await query(
    `SELECT (SELECT COALESCE(SUM(saldo_inicial),0) FROM contas WHERE ativo)
       + COALESCE(SUM(CASE WHEN tipo='receita' THEN valor ELSE -valor END) FILTER (WHERE situacao='realizado' AND pagamento < $1),0) saldo
     FROM lancamentos`,
    [f.de],
  );
  const rows = await query(
    `WITH meses AS (SELECT generate_series(date_trunc('month',$1::date), date_trunc('month',$2::date), '1 month')::date AS mes)
     SELECT to_char(m.mes,'YYYY-MM') mes,
       COALESCE(SUM(l.valor) FILTER (WHERE l.tipo='receita' AND l.situacao='realizado' AND date_trunc('month',l.pagamento)=m.mes AND l.pagamento BETWEEN $1 AND $2),0) rec_real,
       COALESCE(SUM(l.valor) FILTER (WHERE l.tipo='despesa' AND l.situacao='realizado' AND date_trunc('month',l.pagamento)=m.mes AND l.pagamento BETWEEN $1 AND $2),0) desp_real,
       COALESCE(SUM(l.valor) FILTER (WHERE l.tipo='receita' AND l.situacao='previsto' AND date_trunc('month',GREATEST(l.vencimento,current_date))=m.mes),0) rec_prev,
       COALESCE(SUM(l.valor) FILTER (WHERE l.tipo='despesa' AND l.situacao='previsto' AND date_trunc('month',GREATEST(l.vencimento,current_date))=m.mes),0) desp_prev
     FROM meses m LEFT JOIN lancamentos l ON ${centroSql(3)} AND l.situacao <> 'cancelado'
     GROUP BY m.mes ORDER BY m.mes`,
    [f.de, f.ate, f.centro],
  );
  let saldo = f.centro ? 0 : n(ini.saldo);
  return {
    saldoInicial: saldo,
    porCentro: !!f.centro,
    meses: rows.map((r) => {
      const entradas = n(r.rec_real) + n(r.rec_prev);
      const saidas = n(r.desp_real) + n(r.desp_prev);
      saldo += entradas - saidas;
      return {
        mes: String(r.mes),
        recReal: n(r.rec_real), despReal: n(r.desp_real), recPrev: n(r.rec_prev), despPrev: n(r.desp_prev),
        liquido: entradas - saidas,
        saldo: Math.round(saldo * 100) / 100,
      };
    }),
  };
}

/** Totais por categoria (competência) no período. Previstos atrasados entram no mês do vencimento. */
export async function porCategoria(f: Filtro, tipo: "receita" | "despesa", limite = 12) {
  const rows = await query(
    `SELECT COALESCE(k.nome,'Sem categoria') nome, COALESCE(k.grupo,'') grupo, SUM(l.valor) total, COUNT(*) qtd
     FROM lancamentos l LEFT JOIN categorias k ON k.id = l.categoria_id
     WHERE l.tipo = $4 AND l.situacao <> 'cancelado' AND l.competencia BETWEEN $1 AND $2 AND ${centroSql(3)}
     GROUP BY 1,2 ORDER BY total DESC LIMIT $5`,
    [f.de, f.ate, f.centro, tipo, limite],
  );
  return rows.map((r) => ({ nome: String(r.nome), grupo: String(r.grupo), total: n(r.total), qtd: n(r.qtd) }));
}

export async function porCentro(f: Filtro) {
  const rows = await query(
    `SELECT COALESCE(c.nome,'Sem centro de custo') nome,
       COALESCE(SUM(l.valor) FILTER (WHERE l.tipo='receita'),0) receitas,
       COALESCE(SUM(l.valor) FILTER (WHERE l.tipo='despesa'),0) despesas
     FROM lancamentos l LEFT JOIN centros_custo c ON c.id = l.centro_custo_id
     WHERE l.situacao <> 'cancelado' AND l.competencia BETWEEN $1 AND $2
     GROUP BY 1 ORDER BY despesas DESC`,
    [f.de, f.ate],
  );
  return rows.map((r) => ({ nome: String(r.nome), receitas: n(r.receitas), despesas: n(r.despesas) }));
}

export async function maioresContrapartes(f: Filtro, tipo: "receita" | "despesa", limite = 8) {
  const rows = await query(
    `SELECT l.contraparte nome, SUM(l.valor) total, COUNT(*) qtd FROM lancamentos l
     WHERE l.contraparte IS NOT NULL AND l.tipo = $4 AND l.situacao <> 'cancelado' AND l.competencia BETWEEN $1 AND $2 AND ${centroSql(3)}
     GROUP BY 1 ORDER BY total DESC LIMIT $5`,
    [f.de, f.ate, f.centro, tipo, limite],
  );
  return rows.map((r) => ({ nome: String(r.nome), total: n(r.total), qtd: n(r.qtd) }));
}

export type Vencimento = {
  id: string; tipo: string; descricao: string; contraparte: string | null; categoria: string | null; centro: string | null;
  vencimento: string; valor: number; dias: number; documento: string | null;
};

/** Contas a pagar ou a receber em aberto. dias < 0 = em atraso. */
export async function vencimentos(tipo: "receita" | "despesa", opts: { ate?: string | null; centro?: string | null; limite?: number } = {}) {
  const rows = await query(
    `SELECT l.id, l.tipo, l.descricao, l.contraparte, k.nome categoria, c.nome centro, l.documento,
       to_char(COALESCE(l.vencimento,l.competencia),'YYYY-MM-DD') vencimento, l.valor, (COALESCE(l.vencimento,l.competencia) - current_date) dias
     FROM lancamentos l LEFT JOIN categorias k ON k.id = l.categoria_id LEFT JOIN centros_custo c ON c.id = l.centro_custo_id
     WHERE l.tipo = $1 AND l.situacao = 'previsto' AND ($2::date IS NULL OR COALESCE(l.vencimento,l.competencia) <= $2::date) AND ($3::uuid IS NULL OR l.centro_custo_id = $3::uuid)
     ORDER BY COALESCE(l.vencimento,l.competencia), l.valor DESC LIMIT $4`,
    [tipo, opts.ate ?? null, opts.centro ?? null, opts.limite ?? 500],
  );
  return rows.map((r) => ({ ...r, valor: n(r.valor), dias: n(r.dias) })) as Vencimento[];
}

/** Orçado x realizado (competência) por categoria no ano, até o mês informado. */
export async function orcadoRealizado(ano: number, ateMes: number) {
  const rows = await query(
    `WITH o AS (SELECT categoria_id, SUM(valor) orcado FROM orcamento WHERE ano=$1 AND mes <= $2 GROUP BY 1),
          r AS (SELECT categoria_id, SUM(valor) realizado FROM lancamentos
                WHERE situacao <> 'cancelado' AND competencia >= make_date($1,1,1) AND competencia < (make_date($1,$2,1) + interval '1 month')
                GROUP BY 1)
     SELECT k.nome, k.tipo, COALESCE(k.grupo,'') grupo, COALESCE(o.orcado,0) orcado, COALESCE(r.realizado,0) realizado
     FROM categorias k LEFT JOIN o ON o.categoria_id = k.id LEFT JOIN r ON r.categoria_id = k.id
     WHERE o.orcado IS NOT NULL OR r.realizado IS NOT NULL
     ORDER BY k.tipo DESC, COALESCE(o.orcado,0) + COALESCE(r.realizado,0) DESC`,
    [ano, ateMes],
  );
  return rows.map((r) => ({ nome: String(r.nome), tipo: String(r.tipo), grupo: String(r.grupo), orcado: n(r.orcado), realizado: n(r.realizado) }));
}

export async function centros() {
  return query<{ id: string; nome: string }>("SELECT id, nome FROM centros_custo ORDER BY nome");
}

/** Sinaliza se há lançamentos por competência ou caixa no período selecionado. */
export async function temLancamentos(f: Filtro) {
  const [r] = await query<{ existe: boolean }>(
    `SELECT EXISTS(SELECT 1 FROM lancamentos l WHERE situacao <> 'cancelado' AND ${centroSql(3)}
       AND (competencia BETWEEN $1 AND $2 OR (situacao = 'realizado' AND pagamento BETWEEN $1 AND $2))) existe`,
    [f.de, f.ate, f.centro],
  );
  return r.existe;
}
