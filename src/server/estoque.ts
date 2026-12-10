import "server-only";
import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { z } from "zod";
import { one, query, transaction } from "./db";
import type { Usuario } from "./auth";
import { proximoNumero } from "./numeracao";
import { hojeBR } from "@/lib/periodo";
import { permite, type Acao } from "@/lib/permissoes";
import { mil } from "@/lib/compras/requisicoes";
import {
  conferirDestino, conferirDisponivel, conferirLoteValidade, entra, podeEstornarMovimento, tipoEstorno,
  type OrigemMov, type TipoMov,
} from "@/lib/estoque/regras";
import { custoAposEntrada, custoAposEstorno, custoVigente, formaCusto, type PoliticaCusto } from "@/lib/estoque/gestao";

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
  controla_lote: z.boolean().default(false),
  controla_validade: z.boolean().default(false),
  codigo: z.string().trim().toUpperCase().regex(/^[A-Z0-9][A-Z0-9.-]{1,29}$/, "Código: letras, números, ponto ou hífen (2 a 30)."),
  descricao: z.string().trim().min(2).max(160),
  unidade: z.string().trim().min(1).max(10),
  categoria: z.string().trim().max(60).optional().transform((v) => v || null),
  uso: z.enum(["consumo","emprestimo"]).optional(),
  estoque_minimo: z.coerce.number().min(0).default(0),
  custo_referencia: z.union([z.literal(""), z.coerce.number().min(0)]).optional().transform((v) => (v === "" || v === undefined ? null : v)),
});

type ItemDados = z.infer<typeof ItemForm>;
export async function criarItem(u: Usuario, d: Omit<ItemDados, "controla_lote" | "controla_validade"> & Partial<Pick<ItemDados, "controla_lote" | "controla_validade">>) {
  exigir(u, "cadastrar");
  try {
    const r = await one<{ id: string }>(
      "INSERT INTO est_itens (codigo, descricao, unidade, categoria, estoque_minimo, custo_referencia, criado_por, controla_lote, controla_validade, uso) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id",
      [d.codigo, d.descricao, d.unidade, d.categoria, d.estoque_minimo, d.custo_referencia, u.id, d.controla_lote ?? false, d.controla_validade ?? false, d.uso ?? "consumo"],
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
      `INSERT INTO est_movimentos (numero, item_id, local_id, tipo, quantidade, data_movimento, origem_tipo, origem_id, observacao, chave_envio, criado_por,
         motivo, destino_tipo, destino_requisicao_id, destino_descricao)
       VALUES ($1,$2,$3,'saida',$4,$5,'entrega_requisicao',$6,$7,$8,$9,'entrega_interna','requisicao',$10,$11) RETURNING id`,
      [numero, rs.item_id, rs.local_id, rs.quantidade, hoje, rs.ri, `Entregue a ${quem}`.slice(0, 500), chave, u.id, rs.req, quem.slice(0, 200)],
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

// ---------------------------------------------------------------- Etapa 4: entrada avulsa, baixa, estorno

export type NovoMovimento = {
  item_id: string; local_id: string; tipo: TipoMov; quantidade: number; data_movimento: string; origem_tipo: OrigemMov; origem_id?: string | null;
  custo_unitario?: number | null; observacao?: string | null; chave_envio: string; lote?: string | null; validade?: string | null; documento_ref?: string | null;
  motivo?: string | null; destino_tipo?: string | null; destino_centro_custo_id?: string | null; destino_requisicao_id?: string | null; destino_descricao?: string | null;
  estorno_de?: string | null; motivo_estorno?: string | null; atleta_id?: number | null;
};

/** Política de custo do clube (custo médio ou custo de referência). */
export async function politicaCusto(c?: PoolClient): Promise<PoliticaCusto> {
  const sql = "SELECT politica_custo p FROM est_parametros WHERE id";
  const r = c ? (await c.query<{ p: PoliticaCusto }>(sql)).rows[0] : await one<{ p: PoliticaCusto }>(sql);
  return r?.p ?? "medio";
}

/**
 * Custo do movimento e custo médio do item. Entradas elegíveis (compra, saldo inicial, avulsa com custo) atualizam o
 * médio ponderado pelo saldo de todos os locais; o estorno de uma delas desfaz a parte dela. Os demais movimentos
 * (saídas, transferências, devoluções, doações, ajustes) são valorizados pelo custo vigente e não mexem no médio.
 * A linha do item fica travada até o fim da transação, então dois recebimentos do mesmo item não se atropelam.
 */
async function custoDoMovimento(c: PoolClient, m: NovoMovimento) {
  const it = (await c.query<{ cm: number | null; cr: number | null }>("SELECT custo_medio::float cm, custo_referencia::float cr FROM est_itens WHERE id = $1 FOR UPDATE", [m.item_id])).rows[0];
  const vig = custoVigente(await politicaCusto(c), { custo_medio: it?.cm ?? null, custo_referencia: it?.cr ?? null });
  const saldo = async () => (await c.query<{ s: number }>(
    "SELECT COALESCE(SUM(CASE WHEN tipo IN ('entrada','ajuste_entrada') THEN quantidade ELSE -quantidade END), 0)::float s FROM est_movimentos WHERE item_id = $1", [m.item_id])).rows[0].s;
  let custo = m.custo_unitario ?? null;
  let novo: number | null | undefined;
  let saldoAntes: number | null = null;
  if (entra(m.tipo) && m.origem_tipo !== "estorno" && formaCusto(m.origem_tipo, custo)) {
    saldoAntes = await saldo();
    novo = custoAposEntrada(saldoAntes, it?.cm ?? null, m.quantidade, custo!);
  } else if (m.origem_tipo === "estorno" && m.estorno_de) {
    const o = (await c.query<{ tipo: TipoMov; origem_tipo: string; custo: number | null }>(
      "SELECT tipo, origem_tipo, custo_unitario::float custo FROM est_movimentos WHERE id = $1", [m.estorno_de])).rows[0];
    if (o) custo = o.custo;
    if (o && entra(o.tipo) && o.origem_tipo !== "estorno" && formaCusto(o.origem_tipo, o.custo)) {
      saldoAntes = await saldo();
      novo = custoAposEstorno(saldoAntes, it?.cm ?? null, m.quantidade, o.custo!);
    }
  }
  return { custo: custo ?? vig, novo, anterior: it?.cm ?? null, saldoAntes };
}

/** Grava um movimento dentro de uma transação aberta (quem chama já travou e conferiu o saldo). */
export async function inserirMovimento(c: PoolClient, u: Usuario, m: NovoMovimento) {
  const numero = await proximoNumero(c, "MOV", Number(m.data_movimento.slice(0, 4)));
  const k = await custoDoMovimento(c, m);
  const r = await c.query<{ id: string }>(
    `INSERT INTO est_movimentos (numero, item_id, local_id, tipo, quantidade, custo_unitario, data_movimento, origem_tipo, origem_id, observacao, chave_envio, criado_por,
       lote, validade, documento_ref, motivo, destino_tipo, destino_centro_custo_id, destino_requisicao_id, destino_descricao, estorno_de, motivo_estorno, atleta_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23) RETURNING id`,
    [numero, m.item_id, m.local_id, m.tipo, m.quantidade, k.custo, m.data_movimento, m.origem_tipo, m.origem_id ?? null, m.observacao ?? null,
      m.chave_envio, u.id, m.lote ?? null, m.validade ?? null, m.documento_ref ?? null, m.motivo ?? null, m.destino_tipo ?? null, m.destino_centro_custo_id ?? null,
      m.destino_requisicao_id ?? null, m.destino_descricao ?? null, m.estorno_de ?? null, m.motivo_estorno ?? null, m.atleta_id ?? null],
  );
  if (k.novo !== undefined && k.novo !== k.anterior) {
    await c.query("UPDATE est_itens SET custo_medio = $2, custo_atualizado_em = now() WHERE id = $1", [m.item_id, k.novo]);
    await c.query(`INSERT INTO est_custo_historico (item_id, movimento_id, custo_anterior, custo_novo, saldo_anterior, quantidade, custo_entrada) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [m.item_id, r.rows[0].id, k.anterior, k.novo, k.saldoAntes, m.origem_tipo === "estorno" ? -m.quantidade : m.quantidade, k.custo]);
  }
  await auditar(c, u, `estoque.${m.origem_tipo}`, numero, { tipo: m.tipo, item: m.item_id, local: m.local_id, quantidade: m.quantidade, origem: m.origem_id ?? null });
  return { id: r.rows[0].id, numero };
}

const opcional = (max: number) => z.string().trim().max(max).optional().nullable().transform((v) => v || null);
const dataOpc = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable().or(z.literal("")).transform((v) => v || null);

export const EntradaAvulsa = z.object({
  item_id: z.string().uuid("Escolha o item."),
  local_id: z.string().uuid("Escolha o local."),
  origem_tipo: z.enum(["doacao", "devolucao", "inventario", "saldo_inicial"], { message: "Escolha a origem da entrada." }),
  quantidade: z.coerce.number().positive("Quantidade precisa ser maior que zero.").max(9_999_999),
  custo_unitario: z.union([z.literal(""), z.null(), z.coerce.number().min(0)]).optional().transform((v) => (typeof v === "number" ? v : null)),
  data_movimento: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data."),
  lote: opcional(40), validade: dataOpc, documento_ref: opcional(120), observacao: opcional(500),
  chave_envio: z.string().uuid(),
});

async function itemAtivo(c: PoolClient, id: string) {
  const r = await c.query<{ id: string; codigo: string; unidade: string; controla_lote: boolean; controla_validade: boolean }>(
    "SELECT id, codigo, unidade, controla_lote, controla_validade FROM est_itens WHERE id = $1 AND ativo", [id]);
  if (!r.rows[0]) throw new ErroEstoque("Item inativo ou inexistente.");
  return r.rows[0];
}
async function localAtivo(c: PoolClient, id: string) {
  const r = await c.query("SELECT 1 FROM est_locais WHERE id = $1 AND ativo", [id]);
  if (!r.rowCount) throw new ErroEstoque("Local inativo ou inexistente.");
}

/** Entrada sem pedido (doação, devolução, inventário, saldo inicial): só movimenta estoque, sem obrigação financeira. */
export async function registrarEntradaAvulsa(u: Usuario, d: z.infer<typeof EntradaAvulsa>) {
  exigir(u, "movimentar");
  return transaction(async (c) => {
    const ja = await c.query<{ id: string; numero: string }>("SELECT id, numero FROM est_movimentos WHERE chave_envio = $1", [d.chave_envio]);
    if (ja.rows[0]) return { ...ja.rows[0], repetido: true };
    const it = await itemAtivo(c, d.item_id);
    await localAtivo(c, d.local_id);
    const e = conferirLoteValidade(it, d.lote, d.validade, hojeBR().iso, true);
    if (e) throw new ErroEstoque(e);
    await disponivelTravado(c, d.item_id, d.local_id);
    const tipo: TipoMov = d.origem_tipo === "inventario" ? "ajuste_entrada" : "entrada";
    const m = await inserirMovimento(c, u, { ...d, tipo });
    return { ...m, repetido: false };
  });
}

export const Baixa = z.object({
  item_id: z.string().uuid("Escolha o item."),
  local_id: z.string().uuid("Escolha o local."),
  quantidade: z.coerce.number().positive("Quantidade precisa ser maior que zero.").max(9_999_999),
  motivo: z.enum(["consumo", "entrega_interna", "dispensacao", "perda", "vencimento", "avaria", "ajuste", "outro"], { message: "Escolha o motivo." }),
  destino_tipo: z.enum(["setor", "requisicao", "dispensacao", "outro"], { message: "Escolha o destino." }),
  destino_centro_custo_id: z.string().uuid().optional().nullable().or(z.literal("")).transform((v) => v || null),
  destino_requisicao_id: z.string().uuid().optional().nullable().or(z.literal("")).transform((v) => v || null),
  destino_descricao: opcional(200),
  lote: opcional(40), documento_ref: opcional(120), observacao: opcional(500),
  data_movimento: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data."),
  chave_envio: z.string().uuid(),
});

/**
 * Baixa (saída) com motivo e destino. O saldo do item no local é travado na transação: duas baixas
 * ao mesmo tempo esperam uma pela outra, e a segunda vê o saldo já reduzido.
 */
export async function darBaixa(u: Usuario, d: z.infer<typeof Baixa>) {
  exigir(u, "baixar");
  const e = conferirDestino({ destino_tipo: d.destino_tipo, centro_custo_id: d.destino_centro_custo_id, requisicao_id: d.destino_requisicao_id, descricao: d.destino_descricao });
  if (e) throw new ErroEstoque(e);
  return transaction(async (c) => {
    const ja = await c.query<{ id: string; numero: string }>("SELECT id, numero FROM est_movimentos WHERE chave_envio = $1", [d.chave_envio]);
    if (ja.rows[0]) return { ...ja.rows[0], repetido: true };
    const it = await itemAtivo(c, d.item_id);
    await localAtivo(c, d.local_id);
    if (it.controla_lote && !d.lote) throw new ErroEstoque("Este item exige lote: informe o lote que saiu.");
    if (d.destino_centro_custo_id && !(await c.query("SELECT 1 FROM centros_custo WHERE id = $1 AND ativo", [d.destino_centro_custo_id])).rowCount)
      throw new ErroEstoque("Setor inativo ou inexistente.");
    if (d.destino_requisicao_id && !(await c.query("SELECT 1 FROM cmp_requisicoes WHERE id = $1", [d.destino_requisicao_id])).rowCount)
      throw new ErroEstoque("Requisição não encontrada.");
    const s = await disponivelTravado(c, d.item_id, d.local_id);
    const erro = conferirDisponivel(d.quantidade, s.disponivel, it.unidade);
    if (erro) throw new ErroEstoque(erro);
    const m = await inserirMovimento(c, u, {
      ...d, tipo: "saida", origem_tipo: "baixa",
      destino_centro_custo_id: d.destino_tipo === "setor" ? d.destino_centro_custo_id : null,
      destino_requisicao_id: d.destino_tipo === "requisicao" ? d.destino_requisicao_id : null,
    });
    return { ...m, repetido: false };
  });
}

/**
 * Estorno: grava o movimento oposto, ligado ao original, com motivo. Estornar uma entrada exige que
 * o saldo ainda esteja disponível (não se estorna o que já saiu).
 */
export async function estornarMovimento(u: Usuario, id: string, motivo: string, chave: string) {
  exigir(u, "estornar");
  const m = motivo.trim();
  if (m.length < 5) throw new ErroEstoque("Explique o motivo do estorno.");
  return transaction(async (c) => {
    const ja = await c.query<{ id: string; numero: string }>("SELECT id, numero FROM est_movimentos WHERE chave_envio = $1", [chave]);
    if (ja.rows[0]) return { ...ja.rows[0], repetido: true };
    const r = await c.query<{ id: string; numero: string; item_id: string; local_id: string; tipo: TipoMov; quantidade: number; origem_tipo: OrigemMov; estorno_de: string | null; lote: string | null; validade: string | null; estornado: boolean }>(
      `SELECT m.id, m.numero, m.item_id, m.local_id, m.tipo, m.quantidade::float quantidade, m.origem_tipo, m.estorno_de, m.lote, to_char(m.validade, 'YYYY-MM-DD') validade,
              EXISTS (SELECT 1 FROM est_movimentos e WHERE e.estorno_de = m.id) estornado
       FROM est_movimentos m WHERE m.id = $1 FOR UPDATE`, [id]);
    const o = r.rows[0];
    if (!o) throw new ErroEstoque("Movimento não encontrado.");
    const bloqueio = podeEstornarMovimento(o);
    if (bloqueio) throw new ErroEstoque(bloqueio);
    return { ...(await estornarNaTransacao(c, u, o, m, chave)), repetido: false };
  });
}

/** Movimento oposto (usado também no estorno de recebimento). */
export async function estornarNaTransacao(c: PoolClient, u: Usuario, o: { id: string; numero: string; item_id: string; local_id: string; tipo: TipoMov; quantidade: number; lote: string | null; validade: string | null }, motivo: string, chave: string) {
  const s = await disponivelTravado(c, o.item_id, o.local_id);
  if (entra(o.tipo)) {
    const e = conferirDisponivel(o.quantidade, s.disponivel);
    if (e) throw new ErroEstoque(`${o.numero}: não dá para estornar a entrada, parte já saiu ou está reservada. ${e}`);
  }
  return inserirMovimento(c, u, {
    item_id: o.item_id, local_id: o.local_id, tipo: tipoEstorno(o.tipo), quantidade: o.quantidade, data_movimento: hojeBR().iso, origem_tipo: "estorno",
    origem_id: o.id, estorno_de: o.id, motivo_estorno: motivo.slice(0, 500), observacao: `Estorno de ${o.numero}`, lote: o.lote, validade: o.validade, chave_envio: chave,
  });
}

export type Movimento = {
  id: string; numero: string; tipo: TipoMov; origem_tipo: OrigemMov; item_id: string; item: string; codigo: string; unidade: string; local_id: string; local: string;
  quantidade: number; data_movimento: string; custo_unitario: number | null; lote: string | null; validade: string | null; documento_ref: string | null;
  motivo: string | null; destino_tipo: string | null; destino_centro: string | null; destino_requisicao_id: string | null; destino_requisicao: string | null;
  destino_descricao: string | null; observacao: string | null; usuario: string | null; criado_em: string;
  estorno_de: string | null; estorno_de_numero: string | null; motivo_estorno: string | null; estornado_por_id: string | null; estornado_por_numero: string | null;
  recebimento_id: string | null; recebimento: string | null; pedido_id: string | null; pedido: string | null; documento_fiscal: string | null;
  requisicao_origem_id: string | null; requisicao_origem: string | null;
};

const SQL_MOV = `
  SELECT m.id, m.numero, m.tipo, m.origem_tipo, m.item_id, i.descricao item, i.codigo, i.unidade, m.local_id, l.nome local, m.quantidade::float quantidade,
         to_char(m.data_movimento, 'YYYY-MM-DD') data_movimento, m.custo_unitario::float custo_unitario, m.lote, to_char(m.validade, 'YYYY-MM-DD') validade, m.documento_ref,
         m.motivo, m.destino_tipo, cc.nome destino_centro, m.destino_requisicao_id, dr.numero destino_requisicao, m.destino_descricao, m.observacao, u.nome usuario,
         to_char(m.criado_em AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI') criado_em,
         m.estorno_de, eo.numero estorno_de_numero, m.motivo_estorno, ep.id estornado_por_id, ep.numero estornado_por_numero,
         rc.id recebimento_id, rc.numero recebimento, pd.id pedido_id, pd.numero pedido,
         CASE WHEN df.id IS NULL THEN NULL ELSE upper(df.tipo) || ' ' || df.numero || CASE WHEN df.serie <> '' THEN '/' || df.serie ELSE '' END END documento_fiscal,
         rq.id requisicao_origem_id, rq.numero requisicao_origem
  FROM est_movimentos m JOIN est_itens i ON i.id = m.item_id JOIN est_locais l ON l.id = m.local_id LEFT JOIN usuarios u ON u.id = m.criado_por
  LEFT JOIN centros_custo cc ON cc.id = m.destino_centro_custo_id LEFT JOIN cmp_requisicoes dr ON dr.id = m.destino_requisicao_id
  LEFT JOIN est_movimentos eo ON eo.id = m.estorno_de LEFT JOIN est_movimentos ep ON ep.estorno_de = m.id
  LEFT JOIN cmp_recebimentos rc ON m.origem_tipo = 'recebimento_compra' AND rc.id = m.origem_id LEFT JOIN cmp_pedidos pd ON pd.id = rc.pedido_id
  LEFT JOIN fin_documentos_fiscais df ON df.id = rc.documento_fiscal_id
  LEFT JOIN cmp_requisicao_itens ri ON m.origem_tipo = 'entrega_requisicao' AND ri.id = m.origem_id LEFT JOIN cmp_requisicoes rq ON rq.id = ri.requisicao_id`;

export async function consultarMovimentos(u: Usuario, f: { item?: string | null; local?: string | null; tipo?: string | null; origem?: string | null; de?: string | null; ate?: string | null; q?: string | null }) {
  exigir(u, "ver");
  const p: unknown[] = [];
  const w: string[] = [];
  const add = (sql: string, v: unknown) => { p.push(v); w.push(sql.replaceAll("?", `$${p.length}`)); };
  if (f.item && /^[0-9a-f-]{36}$/i.test(f.item)) add("m.item_id = ?", f.item);
  if (f.local && /^[0-9a-f-]{36}$/i.test(f.local)) add("m.local_id = ?", f.local);
  if (f.tipo === "entradas") w.push("m.tipo IN ('entrada','ajuste_entrada')");
  if (f.tipo === "saidas") w.push("m.tipo IN ('saida','ajuste_saida')");
  if (f.origem && /^[a-z_]+$/.test(f.origem)) add("m.origem_tipo = ?", f.origem);
  if (f.de && /^\d{4}-\d{2}-\d{2}$/.test(f.de)) add("m.data_movimento >= ?", f.de);
  if (f.ate && /^\d{4}-\d{2}-\d{2}$/.test(f.ate)) add("m.data_movimento <= ?", f.ate);
  if (f.q?.trim()) add("(m.numero ILIKE ? OR i.descricao ILIKE ? OR i.codigo ILIKE ? OR COALESCE(m.lote,'') ILIKE ? OR COALESCE(m.documento_ref,'') ILIKE ? OR COALESCE(m.destino_descricao,'') ILIKE ?)",
    `%${f.q.trim().replace(/[%_\\]/g, (c) => "\\" + c)}%`);
  return query<Movimento>(`${SQL_MOV} ${w.length ? "WHERE " + w.join(" AND ") : ""} ORDER BY m.criado_em DESC, m.numero DESC LIMIT 1000`, p);
}

export async function obterMovimento(u: Usuario, id: string) {
  exigir(u, "ver");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  return one<Movimento>(`${SQL_MOV} WHERE m.id = $1`, [id]);
}

/** Saldos por item e local, com a validade mais próxima entre as entradas daquele local. */
export async function saldosPorLocal(u: Usuario, f: { q?: string | null; local?: string | null; zerados?: boolean }) {
  exigir(u, "ver");
  const p: unknown[] = [];
  const w: string[] = ["i.ativo"];
  if (f.q?.trim()) { p.push(`%${f.q.trim().replace(/[%_\\]/g, (c) => "\\" + c)}%`); w.push(`(i.codigo ILIKE $${p.length} OR i.descricao ILIKE $${p.length})`); }
  if (f.local && /^[0-9a-f-]{36}$/i.test(f.local)) { p.push(f.local); w.push(`s.local_id = $${p.length}`); }
  if (!f.zerados) w.push("(s.fisico <> 0 OR s.reservado <> 0)");
  return query<{ item_id: string; codigo: string; item: string; unidade: string; estoque_minimo: number; local_id: string; local: string; fisico: number; reservado: number;
    disponivel: number; validade_proxima: string | null; ultimo_mov: string | null }>(
    `WITH s AS (${SALDOS})
     SELECT i.id item_id, i.codigo, i.descricao item, i.unidade, i.estoque_minimo::float estoque_minimo, l.id local_id, l.nome local, s.fisico, s.reservado, s.disponivel,
            (SELECT to_char(MIN(m.validade), 'YYYY-MM-DD') FROM est_movimentos m WHERE m.item_id = i.id AND m.local_id = l.id AND m.validade IS NOT NULL
               AND m.tipo IN ('entrada','ajuste_entrada') AND m.origem_tipo <> 'estorno' AND NOT EXISTS (SELECT 1 FROM est_movimentos e WHERE e.estorno_de = m.id)) validade_proxima,
            (SELECT to_char(MAX(m.data_movimento), 'YYYY-MM-DD') FROM est_movimentos m WHERE m.item_id = i.id AND m.local_id = l.id) ultimo_mov
     FROM s JOIN est_itens i ON i.id = s.item_id JOIN est_locais l ON l.id = s.local_id
     WHERE ${w.join(" AND ")} ORDER BY i.descricao, l.nome LIMIT 3000`,
    p,
  );
}

/** Opções dos formulários de entrada avulsa e baixa. */
export async function opcoesMovimento() {
  const [itens, locais, centros, requisicoes] = await Promise.all([
    query<{ id: string; codigo: string; descricao: string; unidade: string; controla_lote: boolean; controla_validade: boolean }>(
      "SELECT id, codigo, descricao, unidade, controla_lote, controla_validade FROM est_itens WHERE ativo ORDER BY codigo"),
    listarLocais(),
    query<{ id: string; nome: string }>("SELECT id, nome FROM centros_custo WHERE ativo ORDER BY nome"),
    query<{ id: string; numero: string; solicitante: string }>(
      `SELECT r.id, r.numero, u.nome solicitante FROM cmp_requisicoes r JOIN usuarios u ON u.id = r.solicitante_id
       WHERE r.status IN ('aprovada', 'concluida') ORDER BY r.criado_em DESC LIMIT 200`),
  ]);
  return { itens, locais, centros, requisicoes };
}

/** Saldo de um item num local (consulta, sem trava). */
export async function disponivelItemLocal(itemId: string, localId: string) {
  return (await one<{ fisico: number; disponivel: number }>(
    `WITH s AS (${SALDOS}) SELECT COALESCE(fisico, 0)::float fisico, COALESCE(disponivel, 0)::float disponivel FROM s WHERE item_id = $1 AND local_id = $2`,
    [itemId, localId])) ?? { fisico: 0, disponivel: 0 };
}

// ---------------------------------------------------------------- Etapa 8: transferência entre locais

export const Transferencia = z.object({
  item_id: z.string().uuid("Escolha o item."),
  de_local_id: z.string().uuid("Escolha o local de origem."),
  para_local_id: z.string().uuid("Escolha o local de destino."),
  quantidade: z.coerce.number().positive("Quantidade precisa ser maior que zero.").max(9_999_999),
  lote: opcional(40),
  data_movimento: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data."),
  observacao: opcional(500),
  chave_envio: z.string().uuid(),
});
export type Transferencia = z.infer<typeof Transferencia>;

/**
 * Transferência: saída no local de origem e entrada no destino na mesma transação, uma apontando para a outra.
 * O saldo da origem é travado. Reenviar a mesma chave devolve a transferência já feita. Quem chama já conferiu a permissão.
 */
export async function transferirNaTransacao(c: PoolClient, u: Usuario, d: Transferencia, origem: { id?: string | null; observacao?: string | null } = {}) {
  const ja = await c.query<{ id: string; numero: string; par_id: string }>("SELECT id, numero, par_id FROM est_movimentos WHERE chave_envio = $1", [d.chave_envio]);
  if (ja.rows[0]) return { saida_id: ja.rows[0].id, entrada_id: ja.rows[0].par_id, numero: ja.rows[0].numero, repetido: true };
  if (d.de_local_id === d.para_local_id) throw new ErroEstoque("Origem e destino são o mesmo local.");
  const it = await itemAtivo(c, d.item_id);
  await localAtivo(c, d.de_local_id);
  await localAtivo(c, d.para_local_id);
  if (it.controla_lote && !d.lote) throw new ErroEstoque("Este item exige lote: informe o lote transferido.");
  // Trava os dois saldos sempre na mesma ordem (evita espera cruzada entre transferências opostas).
  const [a, b] = [d.de_local_id, d.para_local_id].sort();
  const sa = await disponivelTravado(c, d.item_id, a);
  const sb = await disponivelTravado(c, d.item_id, b);
  const s = a === d.de_local_id ? sa : sb;
  const erro = conferirDisponivel(d.quantidade, s.disponivel, it.unidade);
  if (erro) throw new ErroEstoque(erro);
  // A validade acompanha o lote (a mais recente registrada para ele na origem).
  const validade = d.lote ? (await c.query<{ v: string | null }>(
    "SELECT to_char(MAX(validade),'YYYY-MM-DD') v FROM est_movimentos WHERE item_id = $1 AND local_id = $2 AND lote = $3 AND tipo IN ('entrada','ajuste_entrada')",
    [d.item_id, d.de_local_id, d.lote])).rows[0]?.v ?? null : null;
  const obs = d.observacao ?? origem.observacao ?? null;
  const saida = await inserirMovimento(c, u, {
    item_id: d.item_id, local_id: d.de_local_id, tipo: "saida", quantidade: d.quantidade, data_movimento: d.data_movimento, origem_tipo: "transferencia",
    origem_id: origem.id ?? null, motivo: "entrega_interna", destino_tipo: "outro", destino_descricao: "Transferência para outro local", lote: d.lote, validade,
    observacao: obs, chave_envio: d.chave_envio,
  });
  const entrada = await inserirMovimento(c, u, {
    item_id: d.item_id, local_id: d.para_local_id, tipo: "entrada", quantidade: d.quantidade, data_movimento: d.data_movimento, origem_tipo: "transferencia",
    origem_id: origem.id ?? null, lote: d.lote, validade, observacao: obs, chave_envio: randomUUID(),
  });
  await c.query("UPDATE est_movimentos SET par_id = $2 WHERE id = $1", [saida.id, entrada.id]);
  await c.query("UPDATE est_movimentos SET par_id = $2 WHERE id = $1", [entrada.id, saida.id]);
  return { saida_id: saida.id, entrada_id: entrada.id, numero: saida.numero, repetido: false };
}

/** Transferência pelo Estoque (almoxarifado). */
export async function transferir(u: Usuario, d: Transferencia) {
  exigir(u, "movimentar");
  return transaction((c) => transferirNaTransacao(c, u, d));
}
