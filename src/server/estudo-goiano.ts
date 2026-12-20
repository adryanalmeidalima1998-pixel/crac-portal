import "server-only";
import { modelo, type Modelo } from "@/lib/custo-goiano";
import type { Usuario } from "./auth";
import { revisoes } from "./previsao";
import { query, transaction } from "./db";
import { hojeBR } from "@/lib/periodo";
import { z } from "zod";
export async function consultaEstudo(u: Usuario) {
  if (u.trocar_senha || u.perfil !== "presidencia") return null;
  const [rev] = await revisoes(u, 1);
  if (!rev) return null;
  const [schema] = await query(
    "SELECT to_regclass('fut_estudos_goiano') IS NOT NULL AS pronto",
  );
  if (!schema?.pronto) return null;
  const lista = await query<{
    dados: Modelo;
    versao: number;
    plano: number;
    data: string;
  }>(
    `SELECT s.dados,s.versao,s.plano,to_char(s.criado_em AT TIME ZONE 'America/Sao_Paulo','DD/MM/YYYY HH24:MI') data
 FROM fut_estudos_goiano s WHERE s.entidade=$1 ORDER BY versao DESC LIMIT 12`,
    [rev.entidade],
  );
  return { referencia: rev.dados.referencia, plano: rev.versao, lista };
}
export async function gravarEstudo(u: Usuario, entrada: unknown) {
  const validado = z
    .object({
      dados: modelo,
      plano: z.number().int().positive(),
      versao: z.number().int().nonnegative(),
    })
    .strict()
    .safeParse(entrada);
  if (u.perfil !== "presidencia" || u.trocar_senha || !validado.success)
    return "Sem autorização ou dados inválidos.";
  const { dados, versao, plano } = validado.data;
  if (dados.origem.data > hojeBR().iso || dados.nota.length < 5)
    return "Confira a data e registre o motivo do estudo.";
  return transaction(async (c) => {
    const x = await c.query(
      `SELECT p.entidade,p.versao FROM fut_previsoes p JOIN entidades e ON e.id=p.entidade
 JOIN usuario_entidades ue ON ue.entidade_id=e.id JOIN usuarios u ON u.id=ue.usuario_id
 WHERE u.id=$1 AND u.ativo AND NOT u.trocar_senha AND u.perfil='presidencia' AND e.ativa AND e.nome_curto='CRAC' AND p.temporada=2027 AND p.competicao='Goiano'
 ORDER BY p.versao DESC LIMIT 1 FOR UPDATE OF p FOR SHARE OF u,ue,e`,
      [u.id],
    );
    const r = x.rows[0];
    if (!r || r.versao !== plano)
      return "Confira a entidade e a previsão mais recente.";
    const atual = (
      await c.query(
        "SELECT versao,dados FROM fut_estudos_goiano WHERE entidade=$1 ORDER BY versao DESC LIMIT 1",
        [r.entidade],
      )
    ).rows[0];
    const conflito =
      "Outra revisão já foi salva. Recarregue e confira o histórico.";
    if ((atual?.versao ?? 0) !== versao) return conflito;
    const add = await c.query(
      `INSERT INTO fut_estudos_goiano(entidade,plano,versao,dados,autor)
 SELECT $1,$2,$3,$4::jsonb,$5 WHERE NOT EXISTS (SELECT 1 FROM fut_estudos_goiano WHERE entidade=$1 AND versao=$3-1 AND plano=$2 AND dados=$4::jsonb)
 ON CONFLICT DO NOTHING`,
      [r.entidade, plano, versao + 1, dados, u.id],
    );
    if (!add.rowCount) return "Revisão já registrada. Atualize a página.";
    await c.query(
      "INSERT INTO auditoria(usuario_id,acao,alvo,detalhes) VALUES ($1,'goiano.estudo',$2,$3)",
      [u.id, String(r.entidade), JSON.stringify({ versao: versao + 1, plano })],
    );
    return null;
  });
}
