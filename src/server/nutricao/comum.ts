import "server-only";
import { createHash } from "node:crypto";
import type { PoolClient } from "pg";
import { one, query } from "../db";
import type { Usuario } from "../auth";
import { permite, type Acao } from "@/lib/permissoes";
import { hojeBR } from "@/lib/periodo";

export class ErroNutricao extends Error {}
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const hoje = () => hojeBR().iso;
export const pode = (u: Usuario, acao: Acao) => permite(u.perfil, "nut.nutricao", acao);
export function exigir(u: Usuario, acao: Acao, msg?: string) {
  if (!pode(u, acao)) throw new ErroNutricao(msg ?? "Seu perfil não tem acesso a esta ação da Nutrição.");
}

/** Chave derivada (UUID estável) para os vários movimentos de uma mesma confirmação: reenviar não duplica. */
export function chaveDerivada(base: string, ...partes: (string | number)[]) {
  const h = createHash("sha256").update([base, ...partes].join(":")).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

export async function historico(c: PoolClient, u: Usuario, alvo: string, id: string | null, acao: string, detalhes: object = {}, chave: string | null = null) {
  await c.query("INSERT INTO nut_historico (alvo_tipo, alvo_id, acao, detalhes, chave, usuario_id) VALUES ($1,$2,$3,$4,$5,$6)",
    [alvo, id, acao, JSON.stringify(detalhes), chave, u.id]);
  await c.query("INSERT INTO auditoria (usuario_id, acao, alvo, detalhes) VALUES ($1, $2, $3, $4)", [u.id, `nutricao.${alvo}.${acao}`, id, JSON.stringify(detalhes)]);
}
export type Hist = { acao: string; detalhes: Record<string, unknown>; usuario: string | null; quando: string };
export const lerHistorico = (alvo: string, id: string) => query<Hist>(
  `SELECT h.acao, h.detalhes, us.nome usuario, to_char(h.criado_em AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI') quando
   FROM nut_historico h LEFT JOIN usuarios us ON us.id = h.usuario_id WHERE h.alvo_tipo = $1 AND h.alvo_id = $2 ORDER BY h.id DESC LIMIT 100`, [alvo, id]);

export type Parametros = {
  local_cozinha_id: string | null; cozinha: string | null; local_almoxarifado_id: string | null; almoxarifado: string | null;
  local_suplementos_id: string | null; suplementos: string | null; centro_custo_id: string | null; centro: string | null;
};
export async function parametros(): Promise<Parametros> {
  return (await one<Parametros>(
    `SELECT p.local_cozinha_id, lc.nome cozinha, p.local_almoxarifado_id, la.nome almoxarifado, p.local_suplementos_id, ls.nome suplementos, p.centro_custo_id, cc.nome centro
     FROM nut_parametros p LEFT JOIN est_locais lc ON lc.id = p.local_cozinha_id LEFT JOIN est_locais la ON la.id = p.local_almoxarifado_id
     LEFT JOIN est_locais ls ON ls.id = p.local_suplementos_id LEFT JOIN centros_custo cc ON cc.id = p.centro_custo_id WHERE p.id`))
    ?? { local_cozinha_id: null, cozinha: null, local_almoxarifado_id: null, almoxarifado: null, local_suplementos_id: null, suplementos: null, centro_custo_id: null, centro: null };
}

/** Saldo (físico, reservado, disponível) de itens em locais, sem trava (consulta). */
export async function saldos(itens: string[], locais: string[], dia?:string, client?:PoolClient) {
  if (!itens.length || !locais.length) return new Map<string, { fisico: number; disponivel: number }>();
  const ler = client ? async <T extends import("pg").QueryResultRow>(sql:string,params: unknown[]) => (await client.query<T>(sql,params)).rows : query;
  const r = await ler<{ item_id: string; local_id: string; fisico: number; disponivel: number }>(
    `WITH m AS (SELECT item_id, local_id, SUM(CASE WHEN tipo IN ('entrada','ajuste_entrada') THEN quantidade ELSE -quantidade END) f
                FROM est_movimentos WHERE item_id = ANY($1::uuid[]) AND local_id = ANY($2::uuid[]) AND (validade IS NULL OR validade>=coalesce($3::date,current_date)) GROUP BY 1, 2),
          r AS (SELECT item_id, local_id, SUM(quantidade) q FROM est_reservas WHERE status = 'ativa' AND item_id = ANY($1::uuid[]) AND local_id = ANY($2::uuid[]) GROUP BY 1, 2)
     SELECT COALESCE(m.item_id, r.item_id) item_id, COALESCE(m.local_id, r.local_id) local_id, COALESCE(m.f, 0)::float fisico, (COALESCE(m.f, 0) - COALESCE(r.q, 0))::float disponivel
     FROM m FULL JOIN r ON r.item_id = m.item_id AND r.local_id = m.local_id`, [itens, locais,dia??null]);
  return new Map(r.map((x) => [`${x.item_id}:${x.local_id}`, { fisico: x.fisico, disponivel: x.disponivel }]));
}

/**
 * Lotes com saldo de um item num local, do vencimento mais próximo para o mais distante (FEFO), para baixar ou
 * transferir item que exige lote. Item sem controle de lote: uma linha só, sem lote.
 */
export async function alocarFEFO(c: PoolClient, itemId: string, localId: string, quantidade: number, controlaLote: boolean) {
  if (!controlaLote) return [{ lote: null as string | null, validade: null as string | null, quantidade }];
  const lotes = (await c.query<{ lote: string; validade: string | null; saldo: number }>(
    `SELECT lote, to_char(MAX(validade) FILTER (WHERE tipo IN ('entrada','ajuste_entrada')),'YYYY-MM-DD') validade,
            SUM(CASE WHEN tipo IN ('entrada','ajuste_entrada') THEN quantidade ELSE -quantidade END)::float saldo
     FROM est_movimentos WHERE item_id = $1 AND local_id = $2 AND lote IS NOT NULL GROUP BY lote
     HAVING SUM(CASE WHEN tipo IN ('entrada','ajuste_entrada') THEN quantidade ELSE -quantidade END) > 0 ORDER BY 2 NULLS LAST, lote`, [itemId, localId])).rows;
  const out: { lote: string | null; validade: string | null; quantidade: number }[] = [];
  let resta = Math.round(quantidade * 1000);
  for (const l of lotes) {
    if (resta <= 0) break;
    const q = Math.min(resta, Math.round(l.saldo * 1000));
    out.push({ lote: l.lote, validade: l.validade, quantidade: q / 1000 });
    resta -= q;
  }
  if (resta > 0) throw new ErroNutricao("Saldo por lote insuficiente para este item: confira os lotes no Estoque.");
  return out;
}
