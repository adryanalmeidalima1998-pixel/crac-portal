import "server-only";
import type { PoolClient } from "pg";
import { z } from "zod";
import { one, query, transaction } from "./db";
import type { Usuario } from "./auth";
import { proximoNumero } from "./numeracao";
import { hojeBR } from "@/lib/periodo";
import { permite, type Acao } from "@/lib/permissoes";
import { mil } from "@/lib/compras/requisicoes";

export class ErroEstoque extends Error {}
function exigir(u: Usuario, acao: Acao) {
  if (!permite(u.perfil, "est.estoque", acao)) throw new ErroEstoque("Seu perfil não pode fazer isso.");
}
const auditar = (c: PoolClient, u: Usuario, acao: string, alvo: string, detalhes: object) =>
  c.query("INSERT INTO auditoria (usuario_id, acao, alvo, detalhes) VALUES ($1, $2, $3, $4)", [u.id, acao, alvo, JSON.stringify(detalhes)]);

export type Local = { id: string; nome: string };
export const listarLocais = () => query<Local>("SELECT id, nome FROM est_locais WHERE ativo ORDER BY nome");

/** Saldo por item e local: físico (movimentos), reservado (aprovações ainda não entregues) e disponível. */
const SALDOS = `
  WITH mov AS (
    SELECT item_id, local_id, SUM(CASE WHEN tipo IN ('entrada','ajuste_entrada') THEN quantidade ELSE -quantidade END) fisico
    FROM est_movimentos GROUP BY item_id, local_id),
  res AS (SELECT item_id, local_id, SUM(quantidade) reservado FROM est_reservas WHERE status = 'ativa' GROUP BY item_id, local_id)
  SELECT COALESCE(m.item_id, r.item_id) item_id, COALESCE(m.local_id, r.local_id) local_id,
         COALESCE(m.fisico, 0)::float fisico, COALESCE(r.reservado, 0)::float reservado,
         (COALESCE(m.fisico, 0) - COALESCE(r.reservado, 0))::float disponivel
  FROM mov m FULL JOIN res r ON r.item_id = m.item_id AND r.local_id = m.local_id`;

export type SaldoLocal = { local_id: string; local: string; fisico: number; reservado: number; disponivel: number };
export type ItemEstoque = {
  id: string; codigo: string; descricao: string; unidade: string; categoria: string | null; estoque_minimo: number; custo_referencia: number | null;
  ativo: boolean; fisico: number; reservado: number; disponivel: number; locais: SaldoLocal[];
};

/** Catálogo com saldos. Quem pede compra também consulta (para saber o que já tem no almoxarifado). */
export async function listarItens(f: { q?: string | null; inativos?: boolean } = {}): Promise<ItemEstoque[]> {
  const p: unknown[] = [];
  const w: string[] = [];
  if (!f.inativos) w.push("i.ativo");
  if (f.q?.trim()) { p.push(`%${f.q.trim().replace(/[%_\\]/g, (c) => "\\" + c)}%`); w.push(`(i.codigo ILIKE $1 OR i.descricao ILIKE $1 OR i.categoria ILIKE $1)`); }
  return query<ItemEstoque>(
    `WITH s AS (${SALDOS})
     SELECT i.id, i.codigo, i.descricao, i.unidade, i.categoria, i.estoque_minimo::float estoque_minimo, i.custo_referencia::float custo_referencia, i.ativo,
            COALESCE(SUM(s.fisico), 0)::float fisico, COALESCE(SUM(s.reservado), 0)::float reservado, COALESCE(SUM(s.disponivel), 0)::float disponivel,
            COALESCE(json_agg(json_build_object('local_id', l.id, 'local', l.nome, 'fisico', s.fisico, 'reservado', s.reservado, 'disponivel', s.disponivel)
              ORDER BY l.nome) FILTER (WHERE s.local_id IS NOT NULL), '[]') locais
     FROM est_itens i LEFT JOIN s ON s.item_id = i.id LEFT JOIN est_locais l ON l.id = s.local_id
     ${w.length ? "WHERE " + w.join(" AND ") : ""}
     GROUP BY i.id ORDER BY i.descricao LIMIT 2000`,
    p,
  );
}

/** Disponível de um item num local, dentro de uma transação, com trava para não reservar duas vezes o mesmo saldo. */
export async function disponivelTravado(c: PoolClient, itemId: string, localId: string) {
  await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [`estoque:${itemId}:${localId}`]);
  const r = await c.query<{ disponivel: number; fisico: number }>(
    `SELECT COALESCE((SELECT SUM(CASE WHEN tipo IN ('entrada','ajuste_entrada') THEN quantidade ELSE -quantidade END) FROM est_movimentos WHERE item_id=$1 AND local_id=$2), 0)::float fisico,
            (COALESCE((SELECT SUM(CASE WHEN tipo IN ('entrada','ajuste_entrada') THEN quantidade ELSE -quantidade END) FROM est_movimentos WHERE item_id=$1 AND local_id=$2), 0)
             - COALESCE((SELECT SUM(quantidade) FROM est_reservas WHERE item_id=$1 AND local_id=$2 AND status='ativa'), 0))::float disponivel`,
    [itemId, localId],
  );
  return r.rows[0];
}

export const ItemForm = z.object({
  codigo: z.string().trim().toUpperCase().regex(/^[A-Z0-9][A-Z0-9.-]{1,29}$/, "Código: letras, números, ponto ou hífen (2 a 30)."),
  descricao: z.string().trim().min(2).max(160),
  unidade: z.string().trim().min(1).max(10),
  categoria: z.string().trim().max(60).optional().transform((v) => v || null),
  estoque_minimo: z.coerce.number().min(0).default(0),
  custo_referencia: z.union([z.literal(""), z.coerce.number().min(0)]).optional().transform((v) => (v === "" || v === undefined ? null : v)),
});

export async function criarItem(u: Usuario, d: z.infer<typeof ItemForm>) {
  exigir(u, "cadastrar");
  try {
    const r = await one<{ id: string }>(
      "INSERT INTO est_itens (codigo, descricao, unidade, categoria, estoque_minimo, custo_referencia, criado_por) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id",
      [d.codigo, d.descricao, d.unidade, d.categoria, d.estoque_minimo, d.custo_referencia, u.id],
    );
    await query("INSERT INTO auditoria (usuario_id, acao, alvo, detalhes) VALUES ($1, 'estoque.item_incluir', $2, '{}')", [u.id, d.codigo]);
    return r!.id;
  } catch (e) {
    if ((e as { code?: string }).code === "23505") throw new ErroEstoque("Já existe item com esse código.");
    throw e;
  }
}

export const MovimentoForm = z.object({
  item_id: z.string().uuid(),
  local_id: z.string().uuid(),
  tipo: z.enum(["entrada", "ajuste_entrada", "ajuste_saida"]),
  origem_tipo: z.enum(["saldo_inicial", "inventario", "avulso"]),
  quantidade: z.coerce.number().positive("Quantidade precisa ser maior que zero."),
  custo_unitario: z.union([z.literal(""), z.coerce.number().min(0)]).optional().transform((v) => (v === "" || v === undefined ? null : v)),
  data_movimento: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  observacao: z.string().trim().max(500).optional().transform((v) => v || null),
  chave_envio: z.string().uuid(),
});

/** Entrada ou ajuste manual (saldo inicial, inventário). Ajuste de saída não pode passar do disponível. */
export async function movimentar(u: Usuario, d: z.infer<typeof MovimentoForm>) {
  exigir(u, "movimentar");
  return transaction(async (c) => {
    const ja = await c.query<{ id: string }>("SELECT id FROM est_movimentos WHERE chave_envio = $1", [d.chave_envio]);
    if (ja.rows[0]) return ja.rows[0].id;
    if (d.tipo === "ajuste_saida") {
      const s = await disponivelTravado(c, d.item_id, d.local_id);
      if (mil(d.quantidade) > mil(s.disponivel)) throw new ErroEstoque(`Saldo disponível insuficiente (${s.disponivel}).`);
    }
    const numero = await proximoNumero(c, "MOV", Number(d.data_movimento.slice(0, 4)));
    const r = await c.query<{ id: string }>(
      `INSERT INTO est_movimentos (numero, item_id, local_id, tipo, quantidade, custo_unitario, data_movimento, origem_tipo, observacao, chave_envio, criado_por)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
      [numero, d.item_id, d.local_id, d.tipo, d.quantidade, d.custo_unitario, d.data_movimento, d.origem_tipo, d.observacao, d.chave_envio, u.id],
    );
    await auditar(c, u, "estoque.movimentar", numero, { tipo: d.tipo, item: d.item_id, local: d.local_id, quantidade: d.quantidade });
    return r.rows[0].id;
  });
}

export async function listarMovimentos(limite = 500) {
  return query<{ numero: string; tipo: string; item: string; codigo: string; unidade: string; local: string; quantidade: number; data_movimento: string;
    origem_tipo: string; origem: string | null; usuario: string | null; observacao: string | null }>(
    `SELECT m.numero, m.tipo, i.descricao item, i.codigo, i.unidade, l.nome local, m.quantidade::float quantidade, to_char(m.data_movimento, 'YYYY-MM-DD') data_movimento,
            m.origem_tipo, r.numero origem, u.nome usuario, m.observacao
     FROM est_movimentos m JOIN est_itens i ON i.id = m.item_id JOIN est_locais l ON l.id = m.local_id LEFT JOIN usuarios u ON u.id = m.criado_por
     LEFT JOIN cmp_requisicao_itens ri ON m.origem_tipo = 'entrega_requisicao' AND ri.id = m.origem_id LEFT JOIN cmp_requisicoes r ON r.id = ri.requisicao_id
     ORDER BY m.criado_em DESC LIMIT $1`,
    [limite],
  );
}

/** Reservas aprovadas esperando entrega pelo almoxarifado. */
export async function entregasPendentes(u: Usuario) {
  exigir(u, "ver");
  return query<{ id: string; requisicao_id: string; numero: string; solicitante: string; item: string; codigo: string; unidade: string; local: string;
    quantidade: number; fisico: number; data_necessidade: string; prioridade: string }>(
    `SELECT rs.id, r.id requisicao_id, r.numero, us.nome solicitante, i.descricao item, i.codigo, i.unidade, l.nome local, rs.quantidade::float quantidade,
            COALESCE((SELECT SUM(CASE WHEN tipo IN ('entrada','ajuste_entrada') THEN quantidade ELSE -quantidade END) FROM est_movimentos m WHERE m.item_id = rs.item_id AND m.local_id = rs.local_id), 0)::float fisico,
            to_char(COALESCE(ri.data_necessidade, r.data_necessidade), 'YYYY-MM-DD') data_necessidade, r.prioridade
     FROM est_reservas rs JOIN cmp_requisicao_itens ri ON ri.id = rs.requisicao_item_id JOIN cmp_requisicoes r ON r.id = ri.requisicao_id
     JOIN usuarios us ON us.id = r.solicitante_id JOIN est_itens i ON i.id = rs.item_id JOIN est_locais l ON l.id = rs.local_id
     WHERE rs.status = 'ativa' ORDER BY COALESCE(ri.data_necessidade, r.data_necessidade), r.numero`,
  );
}

/**
 * Entrega confirmada pelo almoxarifado: aqui acontece a baixa física (movimento de saída),
 * a reserva vira "entregue" e a requisição recebe o registro no histórico.
 */
export async function confirmarEntrega(u: Usuario, reservaId: string, recebidoPor: string, chave: string) {
  exigir(u, "entregar");
  const quem = recebidoPor.trim();
  if (quem.length < 2) throw new ErroEstoque("Informe quem recebeu.");
  return transaction(async (c) => {
    const ja = await c.query<{ id: string }>("SELECT id FROM est_movimentos WHERE chave_envio = $1", [chave]);
    if (ja.rows[0]) return { repetido: true };
    const r = await c.query<{ item_id: string; local_id: string; quantidade: number; status: string; ri: string; req: string; numero: string; status_req: string }>(
      `SELECT rs.item_id, rs.local_id, rs.quantidade::float quantidade, rs.status, ri.id ri, r.id req, r.numero, r.status status_req
       FROM est_reservas rs JOIN cmp_requisicao_itens ri ON ri.id = rs.requisicao_item_id JOIN cmp_requisicoes r ON r.id = ri.requisicao_id
       WHERE rs.id = $1 FOR UPDATE OF rs`,
      [reservaId],
    );
    const rs = r.rows[0];
    if (!rs) throw new ErroEstoque("Entrega não encontrada.");
    if (rs.status !== "ativa") throw new ErroEstoque("Esta entrega já foi confirmada ou cancelada.");
    const s = await disponivelTravado(c, rs.item_id, rs.local_id);
    if (mil(rs.quantidade) > mil(s.fisico)) throw new ErroEstoque(`Saldo físico insuficiente no local (${s.fisico}).`);
    const hoje = hojeBR().iso;
    const numero = await proximoNumero(c, "MOV", Number(hoje.slice(0, 4)));
    const m = await c.query<{ id: string }>(
      `INSERT INTO est_movimentos (numero, item_id, local_id, tipo, quantidade, data_movimento, origem_tipo, origem_id, observacao, chave_envio, criado_por)
       VALUES ($1,$2,$3,'saida',$4,$5,'entrega_requisicao',$6,$7,$8,$9) RETURNING id`,
      [numero, rs.item_id, rs.local_id, rs.quantidade, hoje, rs.ri, `Entregue a ${quem}`.slice(0, 500), chave, u.id],
    );
    await c.query("UPDATE est_reservas SET status='entregue', movimento_id=$2, baixada_em=now(), baixada_por=$3, recebido_por=$4 WHERE id=$1", [reservaId, m.rows[0].id, u.id, quem.slice(0, 120)]);
    await c.query(
      "INSERT INTO cmp_requisicao_historico (requisicao_id, acao, de_status, para_status, detalhes, usuario_id) VALUES ($1, 'entrega', $2, $2, $3, $4)",
      [rs.req, rs.status_req, JSON.stringify({ item: rs.ri, quantidade: rs.quantidade, movimento: numero, recebido_por: quem }), u.id],
    );
    await concluirSeAtendida(c, u, rs.req);
    await auditar(c, u, "estoque.entregar", numero, { requisicao: rs.numero, reserva: reservaId });
    return { repetido: false };
  });
}

/** Requisição aprovada sem entrega nem compra pendentes passa a concluída. */
export async function concluirSeAtendida(c: PoolClient, u: Usuario, requisicaoId: string) {
  const r = await c.query<{ pend: boolean; status: string }>(
    `SELECT r.status, (EXISTS (SELECT 1 FROM est_reservas rs JOIN cmp_requisicao_itens ri ON ri.id = rs.requisicao_item_id WHERE ri.requisicao_id = r.id AND rs.status = 'ativa')
        OR EXISTS (SELECT 1 FROM cmp_requisicao_itens ri WHERE ri.requisicao_id = r.id AND ri.qtd_compra > 0 AND ri.status_compra IN ('pendente', 'em_cotacao'))) pend
     FROM cmp_requisicoes r WHERE r.id = $1`,
    [requisicaoId],
  );
  if (r.rows[0]?.status === "aprovada" && !r.rows[0].pend) {
    await c.query("UPDATE cmp_requisicoes SET status = 'concluida', atualizado_em = now() WHERE id = $1", [requisicaoId]);
    await c.query(
      "INSERT INTO cmp_requisicao_historico (requisicao_id, acao, de_status, para_status, usuario_id) VALUES ($1, 'concluir', 'aprovada', 'concluida', $2)",
      [requisicaoId, u.id],
    );
  }
}
