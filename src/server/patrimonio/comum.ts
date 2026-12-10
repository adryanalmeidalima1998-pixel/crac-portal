import "server-only";
import type { PoolClient } from "pg";
import type { Usuario } from "../auth";
import { one, query } from "../db";
import { idsEntidades } from "../entidades";
import { permite, type Acao } from "@/lib/permissoes";
import { hojeBR } from "@/lib/periodo";

export class ErroPatrimonio extends Error {}
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const hoje = () => hojeBR().iso;
export const like = (q: string) => `%${q.trim().replace(/[%_\\]/g, (c) => "\\" + c)}%`;

export function exigir(u: Usuario, acao: Acao, msg?: string) {
  if (!permite(u.perfil, "pat.patrimonio", acao)) throw new ErroPatrimonio(msg ?? "Seu perfil não tem acesso a esta ação do Patrimônio.");
}
export const pode = (u: Usuario, acao: Acao) => permite(u.perfil, "pat.patrimonio", acao);

/** Entidades que o usuário enxerga, com a exigência de poder ver o Patrimônio. */
export async function entidadesPat(u: Usuario) {
  if (!pode(u, "ver")) return [];
  return idsEntidades(u);
}

export async function historico(c: PoolClient, u: Usuario, alvo: "imovel" | "bem" | "manutencao" | "documento" | "locacao" | "parametros", id: string | null, acao: string, detalhes: object = {}, chave: string | null = null) {
  await c.query("INSERT INTO pat_historico (alvo_tipo, alvo_id, acao, detalhes, chave, usuario_id) VALUES ($1,$2,$3,$4,$5,$6)",
    [alvo, id, acao, JSON.stringify(detalhes), chave, u.id]);
  await c.query("INSERT INTO auditoria (usuario_id, acao, alvo, detalhes) VALUES ($1, $2, $3, $4)", [u.id, `patrimonio.${alvo}.${acao}`, id, JSON.stringify(detalhes)]);
}

export type Hist = { acao: string; detalhes: Record<string, unknown>; usuario: string | null; quando: string };
export const lerHistorico = (alvo: string, id: string) => query<Hist>(
  `SELECT h.acao, h.detalhes, us.nome usuario, to_char(h.criado_em AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI') quando
   FROM pat_historico h LEFT JOIN usuarios us ON us.id = h.usuario_id WHERE h.alvo_tipo = $1 AND h.alvo_id = $2 ORDER BY h.id DESC LIMIT 100`, [alvo, id]);

export type Parametros = { organizacao: string; entidade_id: string | null; entidade: string | null; entidade_tipo: string | null; dias_alerta_documento: number; dias_alerta_locacao: number };
export async function parametros(): Promise<Parametros> {
  return (await one<Parametros>(
    `SELECT p.organizacao, p.entidade_id, e.nome entidade, e.tipo entidade_tipo, p.dias_alerta_documento, p.dias_alerta_locacao
     FROM pat_parametros p LEFT JOIN entidades e ON e.id = p.entidade_id WHERE p.id`))
    ?? { organizacao: "a_confirmar", entidade_id: null, entidade: null, entidade_tipo: null, dias_alerta_documento: 60, dias_alerta_locacao: 90 };
}
