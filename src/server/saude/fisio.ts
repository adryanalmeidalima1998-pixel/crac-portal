import "server-only";
import { z } from "zod";
import { query, transaction } from "../db";
import { type Usuario, usuarioAtual } from "../auth";
import { hojeBR } from "@/lib/periodo";
export const tiposFisio = [
  "Fisioterapia",
  "Recuperação",
  "Massagem",
  "Prevenção",
  "Reavaliação",
] as const;
const vinculo = `FROM dm_equipes_autorizadas a
 JOIN usuarios u ON u.id=a.usuario AND u.ativo AND u.perfil='fisioterapia' AND NOT u.trocar_senha
 JOIN fut_equipes q ON q.id=a.equipe AND q.ativa
 JOIN entidades e ON e.id=q.entidade_id AND e.ativa
 JOIN usuario_entidades ue ON ue.usuario_id=u.id AND ue.entidade_id=e.id
 JOIN fut_vinculos v ON v.equipe_id=q.id AND v.fim IS NULL
 JOIN squad s ON s.id=v.atleta_id AND coalesce(s.ativo,true)
 WHERE a.usuario=$1`;
export async function atletasFisio(u: Usuario) {
  return query<{ id: number; nome: string; equipe: string; grupo: string }>(
    `SELECT DISTINCT s.id,s.nome,q.id equipe,q.nome grupo ${vinculo} ORDER BY grupo,s.nome`,
    [u.id],
  );
}
export async function meusRegistros(u: Usuario) {
  return query<{ nome: string; dia: string; tipo: string; periodo: string }>(
    `SELECT l.jogador nome,l.data::text dia,l.tipo_trabalho tipo,l.periodo FROM dm_logs l WHERE l.profissional=$1 AND EXISTS(SELECT 1 ${vinculo} AND q.id=l.equipe_atendimento AND s.id=l.atleta_id) ORDER BY l.criado_em DESC LIMIT 12`,
    [u.id],
  );
}
export async function atendimento(u: Usuario, form: FormData) {
  const d = z
    .object({
      pessoa: z.string(),
      dia: z.iso.date(),
      tipo: z.enum(tiposFisio),
      periodo: z.enum(["Manhã", "Tarde", "Noite"]),
      protocolo: z.uuid(),
    })
    .parse(Object.fromEntries(form));
  const [equipe, id] = z
    .tuple([z.uuid(), z.coerce.number().int().positive()])
    .parse(d.pessoa.split("/"));
  if (u.perfil !== "fisioterapia" || u.trocar_senha || d.dia > hojeBR().iso)
    return false;
  return transaction(async (c) => {
    const res = await c.query(
      `INSERT INTO dm_logs(atleta_id,jogador,categoria,equipe_atendimento,profissional,data,periodo,tipo_trabalho,protocolo)
 SELECT s.id,s.nome,left(q.nome,50),q.id,u.id,$4,$5,$6,$7 ${vinculo} AND q.id=$2 AND s.id=$3 AND v.inicio<=$4::date LIMIT 1
 ON CONFLICT(protocolo) DO NOTHING RETURNING id`,
      [u.id, equipe, id, d.dia, d.periodo, d.tipo, d.protocolo],
    );
    if (!res.rowCount) return false;
    await c.query(
      "INSERT INTO auditoria(usuario_id,acao,alvo) VALUES($1,'fisioterapia.registro',$2)",
      [u.id, String(res.rows[0].id)],
    );
    return true;
  });
}
export async function idsDm() {
  const u = await usuarioAtual();
  if (!u || u.trocar_senha) return [];
  if (u.perfil === "admin") return null;
  if (u.perfil !== "saude") return [];
  return (
    await query<{ id: number }>(
      `SELECT DISTINCT v.atleta_id id FROM fut_vinculos v JOIN fut_equipes q ON q.id=v.equipe_id JOIN entidades e ON e.id=q.entidade_id JOIN usuario_entidades ue ON ue.entidade_id=e.id WHERE ue.usuario_id=$1 AND e.ativa AND q.ativa AND v.fim IS NULL`,
      [u.id],
    )
  ).map((a) => a.id);
}
export async function permiteDm(
  tipo: string,
  id: number,
  novo?: number | null,
) {
  const ids = await idsDm();
  if (!ids) return true;
  if (novo !== undefined && (!novo || !ids.includes(novo))) return false;
  const tabela = tipo === "log" ? "dm_logs" : "dm_cases";
  return (
    (
      await query(
        `SELECT 1 FROM ${tabela} WHERE id=$1 AND atleta_id=ANY($2::int[])`,
        [id, ids],
      )
    ).length > 0
  );
}
