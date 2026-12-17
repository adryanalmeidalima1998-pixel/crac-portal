import "server-only";
import { query, one } from "../db";
import type { Usuario } from "../auth";
import { validarRestricao, validarOcorrencia, ErroClinico } from "@/lib/saude/ligacao-clinica.mjs";

const RESTRICOES = `id, atleta_id, atleta, restricao, regiao, to_char(inicio,'YYYY-MM-DD') AS inicio, to_char(fim,'YYYY-MM-DD') AS fim, observacao, to_char(encerrada_em,'YYYY-MM-DD') AS encerrada_em`;
const OCORRENCIAS = `id, atleta_id, atleta, teste, to_char(data,'YYYY-MM-DD') AS data, interrompeu, regiao, intensidade::float AS intensidade, observacao, to_char(liberado_em,'YYYY-MM-DD') AS liberado_em`;

/** Nome canônico do atleta: o do cadastro quando o id existe; o digitado nos demais casos. */
async function atletaDe(id: number | null, nome: string) {
  if (id) {
    const a = await one<{ id: number; nome: string }>("SELECT id, nome FROM squad WHERE id = $1", [id]);
    if (a) return { id: a.id, nome: a.nome };
  }
  const a = await one<{ id: number; n: number }>("SELECT min(id) id, count(*)::int n FROM squad WHERE lower(btrim(nome)) = lower(btrim($1))", [nome]);
  return { id: a && a.n === 1 ? a.id : null, nome };
}

export async function listarFicha() {
  const [restricoes, ocorrencias] = await Promise.all([
    query(`SELECT ${RESTRICOES} FROM dm_restricoes ORDER BY inicio DESC, id DESC`),
    query(`SELECT ${OCORRENCIAS} FROM dm_ocorrencias_teste WHERE data >= CURRENT_DATE - 180 OR liberado_em IS NULL ORDER BY data DESC, id DESC`),
  ]);
  return { restricoes, ocorrencias };
}

/** Dor relatada no questionário diário (portal ou planilha do CRAC) nos últimos 60 dias. */
export async function dorDoQuestionario(dias = 60) {
  const linhas = await query<{ atleta: string; data: string; dor: number | null; dor_local: string | null; locais: string[] | null }>(
    `SELECT s.nome AS atleta, to_char(b.data,'YYYY-MM-DD') AS data, b.dor::float AS dor, b.dor_local,
            CASE WHEN jsonb_typeof(b.prontidao->'locais') = 'array' THEN ARRAY(SELECT jsonb_array_elements_text(b.prontidao->'locais')) END AS locais
       FROM fis_bem_estar_consulta b JOIN squad s ON s.id = b.atleta_id
      WHERE b.data >= CURRENT_DATE - $1::int
        AND (coalesce(b.dor, 0) > 0 OR nullif(btrim(b.dor_local), '') IS NOT NULL OR b.prontidao->>'temDor' = 'true')`, [dias]);
  return linhas
    .map((l) => ({ atleta: l.atleta, data: l.data, texto: l.dor_local || (l.locais ?? []).join(", "), intensidade: l.dor && l.dor > 0 ? l.dor : null }))
    .filter((l) => l.texto);
}

export async function criarRegistro(u: Usuario, tipo: string, corpo: Record<string, unknown>) {
  if (tipo === "restricao") {
    const p = validarRestricao(corpo);
    const a = await atletaDe(p.atleta_id, p.atleta);
    const [r] = await query(`INSERT INTO dm_restricoes (atleta_id, atleta, restricao, regiao, inicio, fim, observacao, criado_por) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING ${RESTRICOES}`,
      [a.id, a.nome, p.restricao, p.regiao, p.inicio, p.fim, p.observacao, u.id]);
    return r;
  }
  if (tipo === "ocorrencia") {
    const p = validarOcorrencia(corpo);
    const a = await atletaDe(p.atleta_id, p.atleta);
    const [r] = await query(`INSERT INTO dm_ocorrencias_teste (atleta_id, atleta, teste, data, interrompeu, regiao, intensidade, observacao, registrado_por) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING ${OCORRENCIAS}`,
      [a.id, a.nome, p.teste, p.data, p.interrompeu, p.regiao, p.intensidade, p.observacao, u.id]);
    return r;
  }
  throw new ErroClinico("Tipo inválido.");
}

export async function executarAcao(u: Usuario, tipo: string, id: unknown, acao: string) {
  const n = Number(id);
  if (!Number.isInteger(n) || n <= 0) throw new ErroClinico("ID inválido.");
  if (tipo === "ocorrencia" && acao === "liberar") {
    const r = await query("UPDATE dm_ocorrencias_teste SET liberado_em = CURRENT_DATE, liberado_por = $2 WHERE id = $1 AND liberado_em IS NULL RETURNING id", [n, u.id]);
    if (!r.length) throw new ErroClinico("Ocorrência não encontrada ou já liberada.", 404);
    return;
  }
  if (tipo === "restricao" && acao === "encerrar") {
    const r = await query("UPDATE dm_restricoes SET encerrada_em = CURRENT_DATE WHERE id = $1 AND encerrada_em IS NULL RETURNING id", [n]);
    if (!r.length) throw new ErroClinico("Restrição não encontrada ou já encerrada.", 404);
    return;
  }
  throw new ErroClinico("Ação inválida.");
}

/** Pendências sem detalhe clínico, para quem não tem o DM (preparação física, comissão). */
export async function pendenciasLiberacao() {
  return query<{ atleta: string; teste: string; data: string }>(
    "SELECT atleta, teste, to_char(data,'YYYY-MM-DD') AS data FROM dm_ocorrencias_teste WHERE liberado_em IS NULL ORDER BY data DESC");
}
