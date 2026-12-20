import "server-only";
import { query } from "../db";
import { serieTemporada, type EntradaBase, type ItemBase } from "@/lib/folha/indicadores";

const n = (v: unknown) => (v === null || v === undefined ? 0 : Number(v));

export type MesResumo = {
  competencia: string; aba: string | null; origem: "planilha" | "portal"; fechado: boolean; pessoas: number; bruto: number; descontos: number; entradas: number;
  rescisoes: number; aPagar: number; totalPlanilha: number | null; avisos: string[];
  porGrupo: Record<string, number>;
};

const mesesDoAno = "($1::int IS NULL OR (m.competencia >= make_date($1,1,1) AND m.competencia < make_date($1+1,1,1)))";

/** Resumo por mês, em ordem cronológica. */
export async function resumoMeses(ano?: number): Promise<MesResumo[]> {
  const rows = await query(
    `SELECT to_char(m.competencia,'YYYY-MM') competencia, m.aba, m.origem, m.fechado, m.total_planilha, m.avisos,
       (SELECT COUNT(*) FROM folha_itens i WHERE i.mes_id=m.id AND i.grupo <> 'Outras despesas') pessoas,
       (SELECT COALESCE(SUM(remuneracao),0) FROM folha_itens i WHERE i.mes_id=m.id) bruto,
       (SELECT COALESCE(SUM(desconto),0) FROM folha_itens i WHERE i.mes_id=m.id) descontos,
       (SELECT COALESCE(SUM(a_pagar),0) FROM folha_itens i WHERE i.mes_id=m.id) a_pagar,
       (SELECT COALESCE(SUM(COALESCE(trct,0)+COALESCE(multa_fgts,0)),0) FROM folha_itens i WHERE i.mes_id=m.id) rescisoes,
       (SELECT COALESCE(SUM(valor),0) FROM folha_entradas e WHERE e.mes_id=m.id) entradas,
       (SELECT jsonb_object_agg(grupo, total) FROM (SELECT grupo, SUM(COALESCE(remuneracao,0)) total FROM folha_itens i WHERE i.mes_id=m.id GROUP BY grupo) g) por_grupo
     FROM folha_meses m WHERE ${mesesDoAno} ORDER BY m.competencia`, [ano ?? null],
  );
  return rows.map((r) => ({
    competencia: String(r.competencia), aba: r.aba === null ? null : String(r.aba), origem: r.origem as "planilha" | "portal", fechado: !!r.fechado, pessoas: n(r.pessoas), bruto: n(r.bruto), descontos: n(r.descontos),
    entradas: n(r.entradas), rescisoes: n(r.rescisoes), aPagar: n(r.a_pagar),
    totalPlanilha: r.total_planilha === null ? null : n(r.total_planilha), avisos: (r.avisos ?? []) as string[],
    porGrupo: Object.fromEntries(Object.entries((r.por_grupo ?? {}) as Record<string, unknown>).map(([k, v]) => [k, n(v)])),
  }));
}

export type ItemFolha = {
  id: string; atleta_id?:number|null; grupo: string; linha: number; ordem: number; nome: string | null; funcao: string | null; remuneracao: number | null;
  componentes: Record<string, number>; desconto: number | null; antecipacao: number | null; a_pagar: number | null;
  trct: number | null; multa_fgts: number | null; outros: Record<string, number>; contrato: string | null; observacao: string | null; fora_do_total: boolean;
};

export async function detalheMes(competencia: string) {
  if (!/^\d{4}-\d{2}$/.test(competencia)) return null;
  const [m] = await query<{ id: string; aba: string | null; origem: "planilha" | "portal"; fechado: boolean; fechado_em: string | null; fechado_por: string | null; total_planilha: string | null; avisos: string[] }>(
    `SELECT m.id, m.aba, m.origem, m.fechado, to_char(m.fechado_em AT TIME ZONE 'America/Sao_Paulo','DD/MM/YYYY HH24:MI') fechado_em, u.nome fechado_por, m.total_planilha, m.avisos
     FROM folha_meses m LEFT JOIN usuarios u ON u.id = m.fechado_por WHERE m.competencia = $1::date`,
    [`${competencia}-01`],
  );
  if (!m) return null;
  const [itens, entradas] = await Promise.all([
    query<ItemFolha>(
      `SELECT id, atleta_id, grupo, linha, ordem, nome, funcao, remuneracao::float, componentes, desconto::float, antecipacao::float, a_pagar::float,
         trct::float, multa_fgts::float, outros, contrato, observacao, fora_do_total
       FROM folha_itens WHERE mes_id = $1 ORDER BY array_position(ARRAY['Elenco','Prestadores permanentes','Comissão técnica','Outras despesas'], grupo), ordem`,
      [m.id],
    ),
    query<{ id: string; descricao: string; valor: number; linha: number }>("SELECT id, descricao, valor::float, linha FROM folha_entradas WHERE mes_id=$1 ORDER BY linha", [m.id]),
  ]);
  return { id: m.id, aba: m.aba, origem: m.origem, fechado: m.fechado, fechadoEm: m.fechado_em, fechadoPor: m.fechado_por, totalPlanilha: m.total_planilha === null ? null : Number(m.total_planilha), avisos: m.avisos ?? [], itens, entradas };
}

export async function plano(ano: number) {
  const [itens, bicho] = await Promise.all([
    query<{ bloco: "Prestadores permanentes" | "Comissão técnica" | "Elenco"; linha: number; funcao: string; salario: number; insalubridadePct: number; quantidade: number; bdiPct: number | null; observacao: string | null }>(
      `SELECT bloco, linha, funcao, salario::float, insalubridade_pct::float "insalubridadePct", quantidade, bdi_pct::float "bdiPct", observacao
       FROM plano_temporada p JOIN importacoes i ON i.id = p.importacao_id
       WHERE i.mapeamento->>'ano' = $1 ORDER BY array_position(ARRAY['Prestadores permanentes','Comissão técnica','Elenco'], bloco), linha`, [String(ano)],
    ),
    query<{ ordem: number; jogo: string | null; adversario: string | null; local: string | null; vitoria: number | null; empate: number | null }>(
      `SELECT ordem, jogo, adversario, local, vitoria::float, empate::float
       FROM plano_bicho p JOIN importacoes i ON i.id = p.importacao_id
       WHERE i.mapeamento->>'ano' = $1 ORDER BY ordem`, [String(ano)],
    ),
  ]);
  return { itens, bicho };
}

/** Abas do lote solicitado ou do mais recente no exercício. */
export async function abasGuardadas(ano: number, lote?: string) {
  const [imp] = await query<{ id: string; arquivo: string; quando: string }>(
    `SELECT i.id, i.arquivo, to_char(i.criado_em AT TIME ZONE 'America/Sao_Paulo','DD/MM/YYYY HH24:MI') quando
     FROM importacoes i WHERE i.mapeamento->>'ano' = $1 AND ($2::text IS NULL OR i.id::text=$2) AND EXISTS (SELECT 1 FROM planilha_abas a WHERE a.importacao_id = i.id) ORDER BY i.criado_em DESC LIMIT 1`, [String(ano),lote ?? null],
  );
  if (!imp) return null;
  const abas = await query<{ ordem: number; nome: string }>("SELECT ordem, nome FROM planilha_abas WHERE importacao_id=$1 ORDER BY ordem", [imp.id]);
  return { ...imp, abas };
}

export async function aba(importacaoId: string, ordem: number) {
  const [a] = await query<{ nome: string; linhas: unknown[][] }>("SELECT nome, linhas FROM planilha_abas WHERE importacao_id=$1 AND ordem=$2", [importacaoId, ordem]);
  return a ?? null;
}

/** Itens e entradas de todos os meses, no formato dos indicadores. */
export async function baseIndicadores(ano?: number) {
  const [itens, entradas] = await Promise.all([
    query<ItemBase>(
      `SELECT to_char(m.competencia,'YYYY-MM') competencia, i.grupo, i.ordem, i.nome, i.funcao, i.remuneracao::float, i.componentes,
         i.desconto::float, i.antecipacao::float, i.a_pagar::float, i.trct::float, i.multa_fgts::float, i.observacao
       FROM folha_itens i JOIN folha_meses m ON m.id = i.mes_id WHERE ${mesesDoAno} ORDER BY m.competencia, i.ordem`, [ano ?? null],
    ),
    query<EntradaBase>(
      `SELECT to_char(m.competencia,'YYYY-MM') competencia, e.descricao, e.valor::float
       FROM folha_entradas e JOIN folha_meses m ON m.id = e.mes_id WHERE ${mesesDoAno} ORDER BY m.competencia, e.linha`, [ano ?? null],
    ),
  ]);
  return { itens, entradas };
}

export async function indicadoresFolha(ano: number) {
  const { itens, entradas } = await baseIndicadores(ano);
  return serieTemporada(itens, entradas);
}

export async function buscarLinha(id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [r] = await query<ItemFolha & { competencia: string; fechado: boolean }>(
    `SELECT i.id, i.atleta_id, i.grupo, i.linha, i.ordem, i.nome, i.funcao, i.remuneracao::float, i.componentes, i.desconto::float, i.antecipacao::float,
       i.a_pagar::float, i.trct::float, i.multa_fgts::float, i.outros, i.contrato, i.observacao, i.fora_do_total,
       to_char(m.competencia,'YYYY-MM') competencia, m.fechado
     FROM folha_itens i JOIN folha_meses m ON m.id = i.mes_id WHERE i.id = $1`,
    [id],
  );
  return r ?? null;
}
