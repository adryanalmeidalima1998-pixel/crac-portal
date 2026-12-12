import "server-only";
import type { PoolClient } from "pg";
import type { LinhaCalculada } from "@/lib/folha/edicao";
import { transaction } from "../db";
import type { Usuario } from "../auth";
import { atletasParaFolha } from "./atletas";

const ym = /^\d{4}-\d{2}$/;

export class FolhaFechadaError extends Error {
  constructor(competencia: string) {
    super(`A folha de ${competencia} está fechada. Reabra o mês para alterar.`);
  }
}

async function mesEditavel(c: PoolClient, competencia: string) {
  if (!ym.test(competencia)) throw new Error("Mês inválido.");
  const { rows } = await c.query<{ id: string; fechado: boolean }>("SELECT id, fechado FROM folha_meses WHERE competencia = $1::date FOR UPDATE", [`${competencia}-01`]);
  if (!rows[0]) throw new Error("Esse mês não existe no portal.");
  if (rows[0].fechado) throw new FolhaFechadaError(competencia);
  return rows[0].id;
}

async function auditar(c: PoolClient, u: Usuario, acao: string, alvo: string | null, detalhes: object) {
  await c.query("INSERT INTO auditoria (usuario_id, acao, alvo, detalhes) VALUES ($1,$2,$3,$4)", [u.id, acao, alvo, JSON.stringify(detalhes)]);
}

async function tocar(c: PoolClient, mesId: string) {
  await c.query("UPDATE folha_meses SET atualizado_em = now() WHERE id = $1", [mesId]);
}

/** Cria (id nulo) ou altera uma linha da folha do mês. */
export async function salvarLinha(u: Usuario, competencia: string, id: string | null, l: LinhaCalculada, atletaId?:number|null) {
  const atleta=atletaId!=null?(await atletasParaFolha(u)).find(a=>a.id===atletaId):null;
  if(atletaId!=null&&(!atleta||l.grupo!=="Elenco"))throw new Error("Atleta não autorizado ou linha fora do grupo Elenco.");
  return transaction(async (c) => {
    const mesId = await mesEditavel(c, competencia);
    if(atletaId!=null&&(await c.query("SELECT 1 FROM folha_itens WHERE mes_id=$1 AND atleta_id=$2 AND NOT fora_do_total AND ($3::uuid IS NULL OR id<>$3)",[mesId,atletaId,id])).rowCount)throw new Error("Este atleta já possui linha vinculada na competência. Edite a linha existente.");
    const valores = [
      l.grupo, atleta?.nome??l.nome, l.funcao, l.remuneracao, JSON.stringify(l.componentes), l.desconto, l.antecipacao, l.aPagar,
      l.trct, l.multaFgts, l.contrato, l.observacao, u.id,
    ];
    let itemId = id;
    if (id) {
      const r = await c.query(
        `UPDATE folha_itens SET grupo=$1, nome=$2, funcao=$3, remuneracao=$4, componentes=$5, desconto=$6, antecipacao=$7, a_pagar=$8,
           trct=$9, multa_fgts=$10, contrato=$11, observacao=$12, atualizado_por=$13, atualizado_em=now(), atleta_id=CASE WHEN $1<>'Elenco' THEN NULL WHEN $16::boolean THEN $17::int ELSE atleta_id END
         WHERE id=$14 AND mes_id=$15`,
        [...valores, id, mesId, atletaId!==undefined, atletaId??null],
      );
      if (!r.rowCount) throw new Error("Linha não encontrada neste mês.");
    } else {
      const { rows } = await c.query<{ id: string }>(
        `INSERT INTO folha_itens (grupo, nome, funcao, remuneracao, componentes, desconto, antecipacao, a_pagar, trct, multa_fgts, contrato, observacao, atualizado_por, mes_id, linha, ordem, atleta_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,0, (SELECT COALESCE(MAX(ordem),0)+1 FROM folha_itens WHERE mes_id=$14),$15)
         RETURNING id`,
        [...valores, mesId, atletaId??null],
      );
      itemId = rows[0].id;
    }
    await tocar(c, mesId);
    await auditar(c, u, id ? "folha.linha.alterada" : "folha.linha.criada", itemId, { competencia, grupo: l.grupo, funcao: l.funcao, remuneracao: l.remuneracao, atleta_id:atletaId??null });
    return itemId!;
  });
}

export async function excluirLinha(u: Usuario, id: string) {
  return transaction(async (c) => {
    const { rows } = await c.query<{ competencia: string; grupo: string; funcao: string | null; remuneracao: string | null }>(
      `SELECT to_char(m.competencia,'YYYY-MM') competencia, i.grupo, i.funcao, i.remuneracao FROM folha_itens i JOIN folha_meses m ON m.id=i.mes_id WHERE i.id=$1`,
      [id],
    );
    if (!rows[0]) throw new Error("Linha não encontrada.");
    const mesId = await mesEditavel(c, rows[0].competencia);
    await c.query("DELETE FROM folha_itens WHERE id=$1", [id]);
    await tocar(c, mesId);
    await auditar(c, u, "folha.linha.excluida", id, rows[0]);
    return rows[0].competencia;
  });
}

export async function salvarEntrada(u: Usuario, competencia: string, descricao: string, valor: number) {
  return transaction(async (c) => {
    const mesId = await mesEditavel(c, competencia);
    await c.query(
      "INSERT INTO folha_entradas (mes_id, linha, descricao, valor) VALUES ($1, (SELECT COALESCE(MAX(linha),0)+1 FROM folha_entradas WHERE mes_id=$1), $2, $3)",
      [mesId, descricao, valor],
    );
    await tocar(c, mesId);
    await auditar(c, u, "folha.entrada.criada", mesId, { competencia, descricao, valor });
  });
}

export async function excluirEntrada(u: Usuario, id: string) {
  return transaction(async (c) => {
    const { rows } = await c.query<{ competencia: string; descricao: string; valor: string }>(
      "SELECT to_char(m.competencia,'YYYY-MM') competencia, e.descricao, e.valor FROM folha_entradas e JOIN folha_meses m ON m.id=e.mes_id WHERE e.id=$1",
      [id],
    );
    if (!rows[0]) throw new Error("Entrada não encontrada.");
    const mesId = await mesEditavel(c, rows[0].competencia);
    await c.query("DELETE FROM folha_entradas WHERE id=$1", [id]);
    await tocar(c, mesId);
    await auditar(c, u, "folha.entrada.excluida", id, rows[0]);
    return rows[0].competencia;
  });
}

/**
 * Abre um mês novo no portal. Com base, copia as linhas do mês-base: mesmas
 * pessoas, funções, remuneração, composição, contrato e anotações; os valores
 * do mês (desconto, antecipação, rescisão) começam zerados e o "a pagar" volta
 * a ser a remuneração. Entradas só são copiadas se pedido.
 */
export async function abrirMes(u: Usuario, competencia: string, base: string | null, copiarEntradas: boolean) {
  if (!ym.test(competencia) || (base && !ym.test(base))) throw new Error("Mês inválido.");
  return transaction(async (c) => {
    const existe = await c.query("SELECT 1 FROM folha_meses WHERE competencia=$1::date", [`${competencia}-01`]);
    if (existe.rowCount) throw new Error("Esse mês já existe no portal.");
    const { rows } = await c.query<{ id: string }>(
      "INSERT INTO folha_meses (competencia, aba, origem, avisos, conferencias) VALUES ($1::date, NULL, 'portal', '[]', '[]') RETURNING id",
      [`${competencia}-01`],
    );
    const novo = rows[0].id;
    let linhas = 0;
    if (base) {
      const b = await c.query<{ id: string }>("SELECT id FROM folha_meses WHERE competencia=$1::date", [`${base}-01`]);
      if (!b.rows[0]) throw new Error("O mês-base não existe.");
      const r = await c.query(
        `INSERT INTO folha_itens (mes_id, grupo, linha, ordem, nome, funcao, remuneracao, componentes, a_pagar, contrato, observacao, atualizado_por, atleta_id)
         SELECT $1, grupo, 0, ROW_NUMBER() OVER (ORDER BY array_position(ARRAY['Elenco','Prestadores permanentes','Comissão técnica','Outras despesas'], grupo), ordem),
                nome, funcao, remuneracao, componentes, remuneracao, contrato, observacao, $3, atleta_id
         FROM folha_itens WHERE mes_id=$2 AND (remuneracao IS NOT NULL AND remuneracao > 0)`,
        [novo, b.rows[0].id, u.id],
      );
      linhas = r.rowCount ?? 0;
      if (copiarEntradas)
        await c.query("INSERT INTO folha_entradas (mes_id, linha, descricao, valor) SELECT $1, linha, descricao, valor FROM folha_entradas WHERE mes_id=$2", [novo, b.rows[0].id]);
    }
    await auditar(c, u, "folha.mes.aberto", novo, { competencia, base, copiarEntradas, linhas });
    return { linhas };
  });
}

export async function fecharMes(u: Usuario, competencia: string, fechar: boolean) {
  if (!ym.test(competencia)) throw new Error("Mês inválido.");
  return transaction(async (c) => {
    const r = await c.query(
      fechar
        ? "UPDATE folha_meses SET fechado=true, fechado_em=now(), fechado_por=$2, atualizado_em=now() WHERE competencia=$1::date AND NOT fechado"
        : "UPDATE folha_meses SET fechado=false, fechado_em=NULL, fechado_por=NULL, atualizado_em=now() WHERE competencia=$1::date AND fechado AND $2::uuid IS NOT NULL",
      [`${competencia}-01`, u.id],
    );
    if (!r.rowCount) throw new Error(fechar ? "O mês não existe ou já está fechado." : "O mês não existe ou já está aberto.");
    await auditar(c, u, fechar ? "folha.mes.fechado" : "folha.mes.reaberto", competencia, {});
  });
}

/** Meses que a importação não pode sobrescrever (fechados ou criados no portal). */
export async function mesesProtegidos(c: PoolClient, competencias: string[]) {
  if (!competencias.length) return [];
  const { rows } = await c.query<{ c: string }>(
    "SELECT to_char(competencia,'YYYY-MM') c FROM folha_meses WHERE competencia = ANY($1::date[]) AND (fechado OR origem='portal')",
    [competencias.map((x) => `${x}-01`)],
  );
  return rows.map((r) => r.c);
}
