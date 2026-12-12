import "server-only";
import { verificarPedidoFonte } from "../finance/fontes";
import type { PoolClient } from "pg";
import { z } from "zod";
import { one, query, transaction } from "../db";
import type { Usuario } from "../auth";
import { entidadesDoUsuario, idsEntidades } from "../entidades";
import { proximoNumero } from "../numeracao";
import { concluirSeAtendida } from "../estoque";
import { alcadasAtivas, ErroCompras } from "./requisicoes";
import { hojeBR } from "@/lib/periodo";
import { permite } from "@/lib/permissoes";
import {
  apurarPedido, ATIVOS, COMPROMETIDOS, conferirCotacoes, conferirDireto, conferirSaldo, podeExecutarPedido, proximaAcaoPedido, reais,
  statusCompraItem, type AcaoPedido, type ParametrosCompra, type StatusPedido, type StatusRecebimento,
} from "@/lib/compras/pedidos";

const podeComprar = (u: Usuario) => permite(u.perfil, "cmp.pedidos", "incluir");
const veTodos = (u: Usuario) => permite(u.perfil, "cmp.pedidos", "ver_todas");
const UUID = /^[0-9a-f-]{36}$/i;

export const parametrosCompra = async (c?: PoolClient): Promise<ParametrosCompra> => {
  const sql = `SELECT cotacoes_minimas, cotacao_a_partir_de::float cotacao_a_partir_de, pedido_direto_permitido, pedido_direto_limite::float pedido_direto_limite
               FROM cmp_parametros WHERE id`;
  const r = c ? (await c.query<ParametrosCompra>(sql)).rows[0] : await one<ParametrosCompra>(sql);
  return r ?? { cotacoes_minimas: 3, cotacao_a_partir_de: 1000, pedido_direto_permitido: false, pedido_direto_limite: 0 };
};

async function historico(c: PoolClient, u: Usuario, pedido: string, acao: string, de: string | null, para: string | null, motivo: string | null, detalhes: object = {}, chave: string | null = null) {
  await c.query(
    "INSERT INTO cmp_pedido_historico (pedido_id, acao, de_status, para_status, motivo, detalhes, chave, usuario_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)",
    [pedido, acao, de, para, motivo, JSON.stringify(detalhes), chave, u.id],
  );
  await c.query("INSERT INTO auditoria (usuario_id, acao, alvo, detalhes) VALUES ($1, $2, (SELECT numero FROM cmp_pedidos WHERE id = $3), $4)",
    [u.id, `pedido.${acao}`, pedido, JSON.stringify({ de, para, motivo, ...detalhes })]);
}

// ---------------------------------------------------------------- entrada

const num = (msg: string) => z.coerce.number({ message: msg });
const dinheiro = z.union([z.literal(""), z.null(), z.undefined(), z.coerce.number().min(0, "Valor não pode ser negativo.").max(999_999_999)]).optional().transform((v) => (typeof v === "number" ? v : 0));
export const PedidoItemEntrada = z.object({
  requisicao_item_id: z.string().uuid().nullable().optional().or(z.literal("")).transform((v) => v || null),
  item_id: z.string().uuid().nullable().optional().or(z.literal("")).transform((v) => v || null),
  descricao: z.string().trim().min(2, "Descreva o item.").max(300),
  unidade: z.string().trim().min(1, "Informe a unidade.").max(10),
  quantidade: num("Quantidade inválida.").positive("Quantidade precisa ser maior que zero.").max(9_999_999),
  valor_unitario: num("Valor unitário inválido.").min(0, "Valor unitário inválido.").max(99_999_999),
  desconto: dinheiro,
  rateio: z.array(z.object({ centro_custo_id: z.string().uuid("Escolha o centro de custo."), percentual: num("Percentual inválido.") })).min(1, "Escolha o centro de custo.").max(10),
});
export const CotacaoEntrada = z.object({
  fornecedor_id: z.string().uuid("Escolha o fornecedor da cotação."),
  valor_total: num("Valor da cotação inválido.").min(0),
  prazo_entrega_dias: z.union([z.literal(""), z.null(), z.undefined(), z.coerce.number().int().min(0).max(365)]).optional().transform((v) => (typeof v === "number" ? v : null)),
  condicao_pagamento: z.string().trim().max(200).optional().nullable().transform((v) => v || null),
  validade: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable().or(z.literal("")).transform((v) => v || null),
  observacao: z.string().trim().max(1000).optional().nullable().transform((v) => v || null),
  escolhida: z.boolean().default(false),
});
export const PedidoEntrada = z.object({
  entidade_id: z.string().uuid("Escolha a entidade."),
  fornecedor_id: z.string().uuid("Escolha o fornecedor."),
  natureza: z.enum(["material", "servico"]).default("material"),
  prazo_entrega: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable().or(z.literal("")).transform((v) => v || null),
  condicao_pagamento: z.string().trim().min(2, "Informe a condição de pagamento.").max(200),
  observacao: z.string().trim().max(2000).optional().nullable().transform((v) => v || null),
  frete: dinheiro,
  desconto_geral: dinheiro,
  justificativa_direto: z.string().trim().max(2000).optional().nullable().transform((v) => v || null),
  cotacao_justificativa: z.string().trim().max(2000).optional().nullable().transform((v) => v || null),
  itens: z.array(PedidoItemEntrada).min(1, "Inclua ao menos um item.").max(200),
  cotacoes: z.array(CotacaoEntrada).max(10).default([]),
  chave_envio: z.string().uuid(),
});
export type PedidoEntrada = z.infer<typeof PedidoEntrada>;

// ---------------------------------------------------------------- saldo das requisições

/**
 * Trava os itens de requisição citados e confere o saldo autorizado (aprovado para compra menos o
 * que já está em outros pedidos ativos). Devolve descrição, unidade e item de catálogo da origem.
 */
async function conferirOrigem(c: PoolClient, entidade: string, itens: PedidoEntrada["itens"], pedidoId: string | null) {
  const ids = [...new Set(itens.map((i) => i.requisicao_item_id).filter(Boolean) as string[])];
  if (!ids.length) return new Map<string, { descricao: string; unidade: string; item_id: string | null }>();
  const r = await c.query<{ id: string; numero: string; ordem: number; status: string; entidade_id: string; qtd_compra: number; descricao: string; unidade: string; item_id: string | null }>(
    `SELECT ri.id, r.numero, ri.ordem, r.status, r.entidade_id, ri.qtd_compra::float qtd_compra, ri.descricao, ri.unidade, ri.item_id
     FROM cmp_requisicao_itens ri JOIN cmp_requisicoes r ON r.id = ri.requisicao_id WHERE ri.id = ANY($1::uuid[]) ORDER BY ri.id FOR UPDATE OF ri`,
    [ids],
  );
  const origem = new Map(r.rows.map((x) => [x.id, x]));
  for (const id of ids) {
    const o = origem.get(id);
    if (!o) throw new ErroCompras("Item de requisição não encontrado.");
    if (o.entidade_id !== entidade) throw new ErroCompras(`${o.numero}: a requisição é de outra entidade.`);
    if (o.status !== "aprovada") throw new ErroCompras(`${o.numero}: só requisição aprovada gera pedido.`);
  }
  const outros = await c.query<{ id: string; q: number }>(
    `SELECT pi.requisicao_item_id id, SUM(pi.quantidade)::float q FROM cmp_pedido_itens pi JOIN cmp_pedidos p ON p.id = pi.pedido_id
     WHERE pi.requisicao_item_id = ANY($1::uuid[]) AND p.status = ANY($2::text[]) AND ($3::uuid IS NULL OR p.id <> $3)
     GROUP BY pi.requisicao_item_id`,
    [ids, ATIVOS, pedidoId],
  );
  const emOutros = new Map(outros.rows.map((x) => [x.id, x.q]));
  const neste = new Map<string, number>();
  for (const it of itens) if (it.requisicao_item_id) neste.set(it.requisicao_item_id, (Math.round((neste.get(it.requisicao_item_id) ?? 0) * 1000) + Math.round(it.quantidade * 1000)) / 1000);
  const erro = conferirSaldo(ids.map((id) => {
    const o = origem.get(id)!;
    return { rotulo: `${o.numero} item ${o.ordem} (${o.descricao})`, autorizado: o.qtd_compra, em_outros: emOutros.get(id) ?? 0, neste: neste.get(id) ?? 0 };
  }));
  if (erro) throw new ErroCompras(erro);
  return new Map([...origem].map(([k, v]) => [k, { descricao: v.descricao, unidade: v.unidade, item_id: v.item_id }]));
}

/**
 * Situação de compra dos itens de requisição a partir dos pedidos, e da requisição: conclui quando
 * nada mais falta, reabre se um pedido comprometido foi cancelado.
 */
async function recalcularOrigem(c: PoolClient, u: Usuario, reqItens: string[]) {
  if (!reqItens.length) return;
  const r = await c.query<{ id: string; requisicao_id: string; qtd_compra: number; ativos: number; comprometido: number }>(
    `SELECT ri.id, ri.requisicao_id, ri.qtd_compra::float qtd_compra,
            COALESCE(SUM(pi.quantidade) FILTER (WHERE p.status = ANY($2::text[])), 0)::float ativos,
            COALESCE(SUM(pi.quantidade) FILTER (WHERE p.status = ANY($3::text[])), 0)::float comprometido
     FROM cmp_requisicao_itens ri LEFT JOIN cmp_pedido_itens pi ON pi.requisicao_item_id = ri.id LEFT JOIN cmp_pedidos p ON p.id = pi.pedido_id
     WHERE ri.id = ANY($1::uuid[]) GROUP BY ri.id`,
    [reqItens, ATIVOS, COMPROMETIDOS],
  );
  for (const x of r.rows)
    await c.query("UPDATE cmp_requisicao_itens SET status_compra = $2 WHERE id = $1", [x.id, statusCompraItem(x.qtd_compra, x.ativos, x.comprometido)]);
  for (const req of new Set(r.rows.map((x) => x.requisicao_id))) {
    const s = await c.query<{ status: string; pend: boolean }>(
      `SELECT status, EXISTS (SELECT 1 FROM cmp_requisicao_itens WHERE requisicao_id = $1 AND qtd_compra > 0 AND status_compra IN ('pendente','em_cotacao')) pend
       FROM cmp_requisicoes WHERE id = $1`, [req]);
    if (s.rows[0]?.status === "concluida" && s.rows[0].pend) {
      await c.query("UPDATE cmp_requisicoes SET status = 'aprovada', atualizado_em = now() WHERE id = $1", [req]);
      await c.query("INSERT INTO cmp_requisicao_historico (requisicao_id, acao, de_status, para_status, motivo, usuario_id) VALUES ($1,'reabrir','concluida','aprovada',$2,$3)",
        [req, "Pedido de compra cancelado: o item voltou para a fila de compras.", u.id]);
    } else await concluirSeAtendida(c, u, req);
  }
}

// ---------------------------------------------------------------- gravação

async function gravarConteudo(c: PoolClient, u: Usuario, pedidoId: string | null, d: PedidoEntrada) {
  const ents = await idsEntidades(u);
  if (!ents.includes(d.entidade_id)) throw new ErroCompras("Entidade fora do seu acesso.");
  const f = await c.query("SELECT 1 FROM parceiros WHERE id = $1 AND ativo AND 'fornecedor' = ANY(papeis)", [d.fornecedor_id]);
  if (!f.rowCount) throw new ErroCompras("Fornecedor inativo ou sem o papel de fornecedor no cadastro de parceiros.");
  const forns = [...new Set(d.cotacoes.map((x) => x.fornecedor_id))];
  if (forns.length) {
    const fc = await c.query("SELECT 1 FROM parceiros WHERE id = ANY($1::uuid[]) AND ativo", [forns]);
    if ((fc.rowCount ?? 0) < forns.length) throw new ErroCompras("Fornecedor de cotação inativo ou inexistente.");
  }
  const centros = [...new Set(d.itens.flatMap((i) => i.rateio.map((r) => r.centro_custo_id)))];
  const cc = await c.query("SELECT 1 FROM centros_custo WHERE id = ANY($1::uuid[]) AND ativo", [centros]);
  if ((cc.rowCount ?? 0) < centros.length) throw new ErroCompras("Centro de custo inativo ou inexistente.");
  const vinculados = d.itens.filter((i) => i.requisicao_item_id).length;
  if (vinculados && vinculados < d.itens.length)
    throw new ErroCompras("Um pedido é todo de requisição ou todo direto. Faça um pedido separado para os itens sem requisição.");
  const origem = vinculados ? "requisicao" : "direto";
  const catalogo = d.itens.map((i) => i.item_id).filter(Boolean) as string[];
  if (catalogo.length) {
    const ok = await c.query("SELECT 1 FROM est_itens WHERE id = ANY($1::uuid[])", [[...new Set(catalogo)]]);
    if ((ok.rowCount ?? 0) < new Set(catalogo).size) throw new ErroCompras("Item do catálogo inexistente.");
  }
  const dadosOrigem = await conferirOrigem(c, d.entidade_id, d.itens, pedidoId);
  const ap = apurarPedido(d.itens, d.frete, d.desconto_geral);
  if (!ap.ok) throw new ErroCompras(ap.erro);
  const a = ap.a;

  let id = pedidoId;
  if (!id) {
    const numero = await proximoNumero(c, "PC", hojeBR().a);
    const r = await c.query<{ id: string }>(
      `INSERT INTO cmp_pedidos (numero, entidade_id, fornecedor_id, origem, condicao_pagamento, criado_por, chave_envio) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
      [numero, d.entidade_id, d.fornecedor_id, origem, d.condicao_pagamento, u.id, d.chave_envio],
    );
    id = r.rows[0].id;
  }
  const antes = (await c.query<{ r: string }>("SELECT requisicao_item_id r FROM cmp_pedido_itens WHERE pedido_id = $1 AND requisicao_item_id IS NOT NULL", [id])).rows.map((x) => x.r);
  await c.query(
    `UPDATE cmp_pedidos SET entidade_id=$2, fornecedor_id=$3, origem=$4, justificativa_direto=$5, prazo_entrega=$6, condicao_pagamento=$7, observacao=$8,
       subtotal=$9, desconto_itens=$10, desconto_geral=$11, frete=$12, total=$13, cotacao_justificativa=$14, natureza=$15, atualizado_em=now() WHERE id=$1`,
    [id, d.entidade_id, d.fornecedor_id, origem, origem === "direto" ? d.justificativa_direto : null, d.prazo_entrega, d.condicao_pagamento, d.observacao,
      reais(a.subtotal), reais(a.desconto_itens), reais(a.desconto_geral), reais(a.frete), reais(a.total), d.cotacao_justificativa, d.natureza],
  );
  await c.query("DELETE FROM cmp_pedido_itens WHERE pedido_id = $1", [id]);
  for (const [i, it] of d.itens.entries()) {
    const o = it.requisicao_item_id ? dadosOrigem.get(it.requisicao_item_id) : null;
    const x = a.itens[i];
    const pi = await c.query<{ id: string }>(
      `INSERT INTO cmp_pedido_itens (pedido_id, ordem, requisicao_item_id, item_id, descricao, unidade, quantidade, valor_unitario, desconto,
         valor_bruto, valor_liquido, rateio_frete, rateio_desconto_geral, valor_total)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING id`,
      [id, i + 1, it.requisicao_item_id, o ? o.item_id : it.item_id, o ? o.descricao : it.descricao, o ? o.unidade : it.unidade, it.quantidade, it.valor_unitario,
        reais(x.desconto), reais(x.bruto), reais(x.liquido), reais(x.frete), reais(x.desconto_geral), reais(x.total)],
    );
    for (const r of x.rateio)
      await c.query("INSERT INTO cmp_pedido_rateios (pedido_item_id, centro_custo_id, percentual, valor) VALUES ($1,$2,$3,$4)",
        [pi.rows[0].id, r.centro_custo_id, r.percentual, reais(r.valor)]);
  }
  await c.query("DELETE FROM cmp_cotacoes WHERE pedido_id = $1", [id]);
  for (const q of d.cotacoes)
    await c.query(
      `INSERT INTO cmp_cotacoes (pedido_id, fornecedor_id, valor_total, prazo_entrega_dias, condicao_pagamento, validade, observacao, escolhida) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [id, q.fornecedor_id, q.valor_total, q.prazo_entrega_dias, q.condicao_pagamento, q.validade, q.observacao, q.escolhida],
    );
  await recalcularOrigem(c, u, [...new Set([...antes, ...dadosOrigem.keys()])]);
  return { id: id!, total: a.total };
}

const exigirCompras = (u: Usuario) => {
  if (!podeComprar(u)) throw new ErroCompras("Só a equipe de Compras monta pedidos.");
};

/** Cria o pedido (rascunho) e, se pedido, já envia para aprovação. O mesmo formulário reenviado não cria outro. */
export async function criarPedido(u: Usuario, d: PedidoEntrada, enviarJa: boolean) {
  exigirCompras(u);
  const r = await transaction(async (c) => {
    const ja = await c.query<{ id: string }>("SELECT id FROM cmp_pedidos WHERE chave_envio = $1", [d.chave_envio]);
    if (ja.rows[0]) return { id: ja.rows[0].id, repetido: true };
    const g = await gravarConteudo(c, u, null, d);
    await historico(c, u, g.id, "criar", null, "rascunho", null, { total: reais(g.total) });
    return { id: g.id, repetido: false };
  });
  if (enviarJa && !r.repetido) await enviarParaAprovacao(u, r.id);
  return r;
}

type Travado = { id: string; numero: string; status: StatusPedido; criado_por: string; entidade_id: string; total: number; recebimento: StatusRecebimento; centros: string[] };

async function travar(c: PoolClient, u: Usuario, id: string): Promise<Travado> {
  if (!UUID.test(id)) throw new ErroCompras("Pedido não encontrado.");
  const ents = await idsEntidades(u);
  const r = await c.query<Omit<Travado, "centros" | "total"> & { total_c: string }>(
    "SELECT id, numero, status, criado_por, entidade_id, round(total * 100)::bigint::text total_c, status_recebimento recebimento FROM cmp_pedidos WHERE id = $1 FOR UPDATE",
    [id]);
  const p = r.rows[0];
  if (!p || !ents.includes(p.entidade_id)) throw new ErroCompras("Pedido não encontrado.");
  const centros = (await c.query<{ c: string }>(
    "SELECT DISTINCT r.centro_custo_id::text c FROM cmp_pedido_rateios r JOIN cmp_pedido_itens i ON i.id = r.pedido_item_id WHERE i.pedido_id = $1", [id])).rows.map((x) => x.c);
  const { total_c, ...resto } = p;
  return { ...resto, total: Number(total_c), centros };
}

async function checar(c: PoolClient, u: Usuario, id: string, acao: AcaoPedido) {
  const p = await travar(c, u, id);
  const x = podeExecutarPedido(acao, u, p, await alcadasAtivas("pedido"), podeComprar(u));
  if (!x.ok) throw new ErroCompras(x.motivo);
  return p;
}

/** Confirmação com chave já gravada = reenvio do mesmo formulário: não faz nada de novo. */
async function jaConfirmado(c: PoolClient, chave: string | null) {
  if (!chave) return false;
  const r = await c.query("SELECT 1 FROM cmp_pedido_historico WHERE chave = $1 UNION ALL SELECT 1 FROM cmp_pedido_envios WHERE chave = $1", [chave]);
  return (r.rowCount ?? 0) > 0;
}

export async function atualizarPedido(u: Usuario, id: string, d: PedidoEntrada) {
  exigirCompras(u);
  await transaction(async (c) => {
    const p = await checar(c, u, id, "editar");
    const g = await gravarConteudo(c, u, id, d);
    await historico(c, u, id, "editar", p.status, p.status, null, { total: reais(g.total) });
  });
}

/** Regras do clube na hora de pedir a aprovação: cotações e pedido direto. */
async function conferirRegras(c: PoolClient, id: string) {
  const p = (await c.query<{ origem: string; fornecedor_id: string; total_c: string; justificativa_direto: string | null; cotacao_justificativa: string | null }>(
    "SELECT origem, fornecedor_id, round(total * 100)::bigint::text total_c, justificativa_direto, cotacao_justificativa FROM cmp_pedidos WHERE id = $1", [id])).rows[0];
  const total = Number(p.total_c);
  const par = await parametrosCompra(c);
  if (p.origem === "direto") {
    const e = conferirDireto(par, total, p.justificativa_direto);
    if (e) throw new ErroCompras(e);
  }
  const cot = (await c.query<{ fornecedor_id: string; valor_total: number; escolhida: boolean }>(
    "SELECT fornecedor_id, valor_total::float valor_total, escolhida FROM cmp_cotacoes WHERE pedido_id = $1", [id])).rows;
  const e = conferirCotacoes(par, total, p.fornecedor_id, cot, p.cotacao_justificativa);
  if (e) throw new ErroCompras(e);
  if (total <= 0) throw new ErroCompras("O pedido está sem valor.");
}

export async function enviarParaAprovacao(u: Usuario, id: string) {
  exigirCompras(u);
  await transaction(async (c) => {
    const p = await checar(c, u, id, "enviar_aprovacao");
    await conferirRegras(c, id);
    await c.query("UPDATE cmp_pedidos SET status='aguardando_aprovacao', enviado_para_aprovacao_em=now(), atualizado_em=now() WHERE id=$1", [id]);
    await historico(c, u, id, "enviar_aprovacao", p.status, "aguardando_aprovacao", null, { total: reais(p.total) });
  });
}

/** Aprovação: confere alçada, regras e (de novo, travando) o saldo das requisições. Vira compromisso de compra. */
export async function aprovarPedido(u: Usuario, id: string, observacao: string | null, chave: string | null) {
  return transaction(async (c) => {
    const p = await travar(c, u, id);
    if (await jaConfirmado(c, chave)) return { repetido: true };
    const x = podeExecutarPedido("aprovar", u, p, await alcadasAtivas("pedido"), podeComprar(u));
    if (!x.ok) throw new ErroCompras(x.motivo);
    await conferirRegras(c, id);
    await verificarPedidoFonte(c,id);
    const itens = (await c.query<{ requisicao_item_id: string | null; quantidade: number; descricao: string; unidade: string }>(
      "SELECT requisicao_item_id, quantidade::float quantidade, descricao, unidade FROM cmp_pedido_itens WHERE pedido_id = $1", [id])).rows;
    const ent = (await c.query<{ e: string }>("SELECT entidade_id e FROM cmp_pedidos WHERE id = $1", [id])).rows[0].e;
    await conferirOrigem(c, ent, itens.map((i) => ({ ...i, item_id: null, valor_unitario: 0, desconto: 0, rateio: [] })), id);
    await c.query("UPDATE cmp_pedidos SET status='aprovado', aprovador_id=$2, decidido_em=now(), atualizado_em=now() WHERE id=$1", [id, u.id]);
    await historico(c, u, id, "aprovar", p.status, "aprovado", observacao, { total: reais(p.total) }, chave);
    await recalcularOrigem(c, u, itens.map((i) => i.requisicao_item_id).filter(Boolean) as string[]);
    return { repetido: false };
  });
}

async function decidir(u: Usuario, id: string, acao: "devolver" | "recusar" | "cancelar", motivo: string, chave: string | null) {
  const m = motivo.trim();
  if (m.length < 5) throw new ErroCompras("Explique o motivo.");
  const para = { devolver: "devolvido", recusar: "recusado", cancelar: "cancelado" }[acao];
  return transaction(async (c) => {
    const p = await travar(c, u, id);
    if (await jaConfirmado(c, chave)) return { repetido: true };
    const x = podeExecutarPedido(acao, u, p, await alcadasAtivas("pedido"), podeComprar(u));
    if (!x.ok) throw new ErroCompras(x.motivo);
    await c.query(
      `UPDATE cmp_pedidos SET status=$2, atualizado_em=now() ${acao === "cancelar" ? "" : ", aprovador_id=$3, decidido_em=now()"} WHERE id=$1`,
      acao === "cancelar" ? [id, para] : [id, para, u.id]);
    await historico(c, u, id, acao, p.status, para, m.slice(0, 1000), {}, chave);
    const reqs = (await c.query<{ r: string }>("SELECT requisicao_item_id r FROM cmp_pedido_itens WHERE pedido_id = $1 AND requisicao_item_id IS NOT NULL", [id])).rows.map((x) => x.r);
    await recalcularOrigem(c, u, reqs);
    return { repetido: false };
  });
}
export const devolverPedido = (u: Usuario, id: string, motivo: string, chave: string | null = null) => decidir(u, id, "devolver", motivo, chave);
export const recusarPedido = (u: Usuario, id: string, motivo: string, chave: string | null = null) => decidir(u, id, "recusar", motivo, chave);
export const cancelarPedido = (u: Usuario, id: string, motivo: string, chave: string | null = null) => decidir(u, id, "cancelar", motivo, chave);

export const EnvioEntrada = z.object({
  meio: z.enum(["email", "whatsapp", "portal", "impresso", "outro"], { message: "Escolha o meio de envio." }),
  destinatario: z.string().trim().max(200).optional().nullable().transform((v) => v || null),
  observacao: z.string().trim().max(500).optional().nullable().transform((v) => v || null),
  chave: z.string().uuid(),
});

/** Marca o envio ao fornecedor. O primeiro muda o status; os seguintes ficam registrados como reenvio. */
export async function marcarEnvio(u: Usuario, id: string, d: z.infer<typeof EnvioEntrada>) {
  exigirCompras(u);
  return transaction(async (c) => {
    const p = await travar(c, u, id);
    if (await jaConfirmado(c, d.chave)) return { repetido: true };
    const x = podeExecutarPedido("marcar_envio", u, p, [], podeComprar(u));
    if (!x.ok) throw new ErroCompras(x.motivo);
    await c.query("INSERT INTO cmp_pedido_envios (pedido_id, meio, destinatario, observacao, chave, usuario_id) VALUES ($1,$2,$3,$4,$5,$6)",
      [id, d.meio, d.destinatario, d.observacao, d.chave, u.id]);
    if (p.status === "aprovado") await c.query("UPDATE cmp_pedidos SET status='enviado', enviado_em=now(), atualizado_em=now() WHERE id=$1", [id]);
    await historico(c, u, id, p.status === "aprovado" ? "enviar_fornecedor" : "reenviar_fornecedor", p.status, "enviado", d.observacao,
      { meio: d.meio, destinatario: d.destinatario });
    return { repetido: false };
  });
}

// ---------------------------------------------------------------- leitura

export type LinhaPedido = {
  id: string; numero: string; fornecedor: string; entidade: string; origem: "requisicao" | "direto"; requisicoes: string[]; data_pedido: string; prazo_entrega: string | null;
  total: number; status: StatusPedido; status_recebimento: StatusRecebimento; criado_por: string; criador: string; proxima: string; centros: string[];
};

export async function listarPedidos(u: Usuario, f: { escopo?: "todos" | "aprovar"; status?: string | null; recebimento?: string | null; origem?: string | null; q?: string | null }) {
  const ents = await idsEntidades(u);
  if (!ents.length) return [];
  const escopo = f.escopo === "aprovar" || !veTodos(u) ? "aprovar" : "todos";
  const p: unknown[] = [ents];
  const w = ["p.entidade_id = ANY($1::uuid[])"];
  const add = (sql: string, v: unknown) => { p.push(v); w.push(sql.replaceAll("?", `$${p.length}`)); };
  if (escopo === "aprovar") { w.push("p.status = 'aguardando_aprovacao'"); add("p.criado_por <> ?", u.id); }
  if (f.status && /^[a-z_]+$/.test(f.status)) add("p.status = ?", f.status);
  if (f.recebimento && /^[a-z]+$/.test(f.recebimento)) add("p.status_recebimento = ?", f.recebimento);
  if (f.origem === "requisicao" || f.origem === "direto") add("p.origem = ?", f.origem);
  if (f.q?.trim()) add(`(p.numero ILIKE ? OR pa.nome ILIKE ? OR COALESCE(pa.nome_fantasia,'') ILIKE ? OR EXISTS (SELECT 1 FROM cmp_pedido_itens x WHERE x.pedido_id = p.id AND x.descricao ILIKE ?))`,
    `%${f.q.trim().replace(/[%_\\]/g, (c) => "\\" + c)}%`);
  const linhas = await query<Omit<LinhaPedido, "proxima">>(
    `SELECT p.id, p.numero, COALESCE(pa.nome_fantasia, pa.nome) fornecedor, e.nome_curto entidade, p.origem, to_char(p.data_pedido, 'YYYY-MM-DD') data_pedido,
            to_char(p.prazo_entrega, 'YYYY-MM-DD') prazo_entrega, p.total::float total, p.status, p.status_recebimento, p.criado_por, cr.nome criador,
            COALESCE((SELECT array_agg(DISTINCT r.numero ORDER BY r.numero) FROM cmp_pedido_itens i JOIN cmp_requisicao_itens ri ON ri.id = i.requisicao_item_id
                      JOIN cmp_requisicoes r ON r.id = ri.requisicao_id WHERE i.pedido_id = p.id), '{}') requisicoes,
            COALESCE((SELECT array_agg(DISTINCT ra.centro_custo_id::text) FROM cmp_pedido_itens i JOIN cmp_pedido_rateios ra ON ra.pedido_item_id = i.id WHERE i.pedido_id = p.id), '{}') centros
     FROM cmp_pedidos p JOIN parceiros pa ON pa.id = p.fornecedor_id JOIN entidades e ON e.id = p.entidade_id JOIN usuarios cr ON cr.id = p.criado_por
     WHERE ${w.join(" AND ")} ORDER BY p.criado_em DESC LIMIT 500`,
    p,
  );
  let out = linhas.map((l) => ({ ...l, proxima: proximaAcaoPedido(l.status, l.status_recebimento) }));
  if (escopo === "aprovar") {
    const alc = await alcadasAtivas("pedido");
    out = out.filter((l) => podeExecutarPedido("aprovar", u, { status: l.status, criado_por: l.criado_por, total: Math.round(l.total * 100), centros: l.centros, recebimento: l.status_recebimento }, alc, podeComprar(u)).ok);
  }
  return out;
}

export type ItemPedido = {
  id: string; ordem: number; requisicao_item_id: string | null; requisicao_id: string | null; requisicao: string | null; requisicao_ordem: number | null;
  item_id: string | null; codigo: string | null; descricao: string; unidade: string; quantidade: number; valor_unitario: number; desconto: number;
  valor_bruto: number; valor_liquido: number; rateio_frete: number; rateio_desconto_geral: number; valor_total: number; qtd_recebida: number;
  rateio: { centro_custo_id: string; centro: string; percentual: number; valor: number }[];
};
export type Pedido = {
  id: string; numero: string; entidade_id: string; entidade: string; entidade_cnpj: string | null; fornecedor_id: string; fornecedor: string; fornecedor_documento: string | null;
  fornecedor_email: string | null; fornecedor_telefone: string | null; fornecedor_cidade: string | null; origem: "requisicao" | "direto"; justificativa_direto: string | null; natureza: "material" | "servico";
  status: StatusPedido; status_recebimento: StatusRecebimento; data_pedido: string; prazo_entrega: string | null; condicao_pagamento: string; observacao: string | null;
  subtotal: number; desconto_itens: number; desconto_geral: number; frete: number; total: number; cotacao_justificativa: string | null;
  criado_por: string; criador: string; aprovador: string | null; decidido_em: string | null; enviado_em: string | null; criado_em: string; proxima: string;
  itens: ItemPedido[];
  cotacoes: { fornecedor_id: string; fornecedor: string; valor_total: number; prazo_entrega_dias: number | null; condicao_pagamento: string | null; validade: string | null; observacao: string | null; escolhida: boolean }[];
  historico: { acao: string; de_status: string | null; para_status: string | null; motivo: string | null; detalhes: Record<string, unknown>; usuario: string | null; quando: string }[];
  envios: { meio: string; destinatario: string | null; observacao: string | null; usuario: string | null; quando: string }[];
  pode: Record<AcaoPedido, boolean>; motivo_bloqueio: Partial<Record<AcaoPedido, string>>;
};

/** Um pedido, se o usuário pode vê-lo: Compras e financeiro veem todos; aprovador vê o que decide ou decidiu. */
export async function obterPedido(u: Usuario, id: string): Promise<Pedido | null> {
  if (!UUID.test(id)) return null;
  const ents = await idsEntidades(u);
  const p = await one<Omit<Pedido, "itens" | "cotacoes" | "historico" | "envios" | "pode" | "motivo_bloqueio" | "proxima"> & { aprovador_id: string | null }>(
    `SELECT p.id, p.numero, p.entidade_id, e.nome entidade, e.cnpj entidade_cnpj, p.fornecedor_id, pa.nome fornecedor, pa.documento fornecedor_documento,
            pa.email fornecedor_email, pa.telefone fornecedor_telefone, concat_ws('/', pa.cidade, pa.uf) fornecedor_cidade, p.origem, p.justificativa_direto, p.natureza,
            p.status, p.status_recebimento, to_char(p.data_pedido, 'YYYY-MM-DD') data_pedido, to_char(p.prazo_entrega, 'YYYY-MM-DD') prazo_entrega,
            p.condicao_pagamento, p.observacao, p.subtotal::float subtotal, p.desconto_itens::float desconto_itens, p.desconto_geral::float desconto_geral,
            p.frete::float frete, p.total::float total, p.cotacao_justificativa, p.criado_por, cr.nome criador, ap.nome aprovador, p.aprovador_id,
            to_char(p.decidido_em AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI') decidido_em,
            to_char(p.enviado_em AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI') enviado_em,
            to_char(p.criado_em AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI') criado_em
     FROM cmp_pedidos p JOIN entidades e ON e.id = p.entidade_id JOIN parceiros pa ON pa.id = p.fornecedor_id JOIN usuarios cr ON cr.id = p.criado_por
     LEFT JOIN usuarios ap ON ap.id = p.aprovador_id
     WHERE p.id = $1 AND p.entidade_id = ANY($2::uuid[])`,
    [id, ents],
  );
  if (!p) return null;
  const itens = await query<Omit<ItemPedido, "rateio">>(
    `SELECT i.id, i.ordem, i.requisicao_item_id, r.id requisicao_id, r.numero requisicao, ri.ordem requisicao_ordem, i.item_id, ei.codigo, i.descricao, i.unidade,
            i.quantidade::float quantidade, i.valor_unitario::float valor_unitario, i.desconto::float desconto, i.valor_bruto::float valor_bruto,
            i.valor_liquido::float valor_liquido, i.rateio_frete::float rateio_frete, i.rateio_desconto_geral::float rateio_desconto_geral,
            i.valor_total::float valor_total, i.qtd_recebida::float qtd_recebida
     FROM cmp_pedido_itens i LEFT JOIN cmp_requisicao_itens ri ON ri.id = i.requisicao_item_id LEFT JOIN cmp_requisicoes r ON r.id = ri.requisicao_id
     LEFT JOIN est_itens ei ON ei.id = i.item_id WHERE i.pedido_id = $1 ORDER BY i.ordem`, [id]);
  const rateios = await query<{ pedido_item_id: string; centro_custo_id: string; centro: string; percentual: number; valor: number }>(
    `SELECT ra.pedido_item_id, ra.centro_custo_id, cc.nome centro, ra.percentual::float percentual, ra.valor::float valor
     FROM cmp_pedido_rateios ra JOIN cmp_pedido_itens i ON i.id = ra.pedido_item_id JOIN centros_custo cc ON cc.id = ra.centro_custo_id
     WHERE i.pedido_id = $1 ORDER BY ra.percentual DESC, cc.nome`, [id]);
  const ctx = { status: p.status, criado_por: p.criado_por, total: Math.round(p.total * 100), centros: [...new Set(rateios.map((r) => r.centro_custo_id))], recebimento: p.status_recebimento };
  const alc = await alcadasAtivas("pedido");
  const decide = p.status === "aguardando_aprovacao" && podeExecutarPedido("aprovar", u, ctx, alc, podeComprar(u)).ok;
  const recebe = (permite(u.perfil, "est.estoque", "receber") || permite(u.perfil, "cmp.pedidos", "receber")) && (p.status === "aprovado" || p.status === "enviado");
  if (!(veTodos(u) || p.criado_por === u.id || p.aprovador_id === u.id || decide || recebe)) return null;
  const [cotacoes, hist, envios] = await Promise.all([
    query<Pedido["cotacoes"][number]>(
      `SELECT c.fornecedor_id, COALESCE(pa.nome_fantasia, pa.nome) fornecedor, c.valor_total::float valor_total, c.prazo_entrega_dias, c.condicao_pagamento,
              to_char(c.validade, 'YYYY-MM-DD') validade, c.observacao, c.escolhida
       FROM cmp_cotacoes c JOIN parceiros pa ON pa.id = c.fornecedor_id WHERE c.pedido_id = $1 ORDER BY c.valor_total, pa.nome`, [id]),
    query<Pedido["historico"][number]>(
      `SELECT h.acao, h.de_status, h.para_status, h.motivo, h.detalhes, u.nome usuario, to_char(h.criado_em AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI') quando
       FROM cmp_pedido_historico h LEFT JOIN usuarios u ON u.id = h.usuario_id WHERE h.pedido_id = $1 ORDER BY h.id`, [id]),
    query<Pedido["envios"][number]>(
      `SELECT e.meio, e.destinatario, e.observacao, u.nome usuario, to_char(e.criado_em AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI') quando
       FROM cmp_pedido_envios e LEFT JOIN usuarios u ON u.id = e.usuario_id WHERE e.pedido_id = $1 ORDER BY e.criado_em`, [id]),
  ]);
  const acoes: AcaoPedido[] = ["editar", "enviar_aprovacao", "aprovar", "devolver", "recusar", "cancelar", "marcar_envio"];
  const pode = {} as Record<AcaoPedido, boolean>;
  const motivo: Partial<Record<AcaoPedido, string>> = {};
  for (const a of acoes) {
    const x = podeExecutarPedido(a, u, ctx, alc, podeComprar(u));
    pode[a] = x.ok;
    if (!x.ok) motivo[a] = x.motivo;
  }
  const { aprovador_id: _a, ...resto } = p;
  return {
    ...resto, proxima: proximaAcaoPedido(p.status, p.status_recebimento),
    itens: itens.map((i) => ({ ...i, rateio: rateios.filter((r) => r.pedido_item_id === i.id).map(({ pedido_item_id: _p, ...r }) => r) })),
    cotacoes, historico: hist, envios, pode, motivo_bloqueio: motivo,
  };
}

/** Itens de requisições aprovadas com saldo a pedir, para montar o pedido. */
export async function itensParaPedido(u: Usuario, ids: string[] | null) {
  exigirCompras(u);
  const ents = await idsEntidades(u);
  return query<{ id: string; requisicao_id: string; numero: string; ordem: number; entidade_id: string; item_id: string | null; codigo: string | null; descricao: string; unidade: string;
    autorizado: number; em_pedidos: number; saldo: number; valor_unitario_estimado: number | null; centro_custo_id: string; centro: string; data_necessidade: string; prioridade: string; solicitante: string }>(
    `SELECT ri.id, r.id requisicao_id, r.numero, ri.ordem, r.entidade_id, ri.item_id, ei.codigo, ri.descricao, ri.unidade, ri.qtd_compra::float autorizado,
            COALESCE(pp.q, 0)::float em_pedidos, (ri.qtd_compra - COALESCE(pp.q, 0))::float saldo, ri.valor_unitario_estimado::float valor_unitario_estimado,
            ri.centro_custo_id, cc.nome centro, to_char(COALESCE(ri.data_necessidade, r.data_necessidade), 'YYYY-MM-DD') data_necessidade, r.prioridade, us.nome solicitante
     FROM cmp_requisicao_itens ri JOIN cmp_requisicoes r ON r.id = ri.requisicao_id JOIN centros_custo cc ON cc.id = ri.centro_custo_id
     JOIN usuarios us ON us.id = r.solicitante_id LEFT JOIN est_itens ei ON ei.id = ri.item_id
     LEFT JOIN LATERAL (SELECT SUM(pi.quantidade) q FROM cmp_pedido_itens pi JOIN cmp_pedidos p ON p.id = pi.pedido_id
                        WHERE pi.requisicao_item_id = ri.id AND p.status = ANY($2::text[])) pp ON true
     WHERE r.status = 'aprovada' AND ri.qtd_compra > 0 AND r.entidade_id = ANY($1::uuid[]) AND ri.qtd_compra > COALESCE(pp.q, 0)
       AND ($3::uuid[] IS NULL OR ri.id = ANY($3::uuid[]))
     ORDER BY CASE r.prioridade WHEN 'urgente' THEN 0 WHEN 'alta' THEN 1 WHEN 'normal' THEN 2 ELSE 3 END, COALESCE(ri.data_necessidade, r.data_necessidade), r.numero, ri.ordem`,
    [ents, ATIVOS, ids && ids.length ? ids : null],
  );
}

/** Opções do formulário de pedido. */
export async function opcoesPedido(u: Usuario) {
  exigirCompras(u);
  const [entidades, fornecedores, parceiros, centros, catalogo, parametros] = await Promise.all([
    entidadesDoUsuario(u),
    query<{ id: string; nome: string; documento: string | null }>("SELECT id, COALESCE(nome_fantasia, nome) nome, documento FROM parceiros WHERE ativo AND 'fornecedor' = ANY(papeis) ORDER BY 2"),
    query<{ id: string; nome: string }>("SELECT id, COALESCE(nome_fantasia, nome) nome FROM parceiros WHERE ativo AND 'fornecedor' = ANY(papeis) ORDER BY 2"),
    query<{ id: string; nome: string }>("SELECT id, nome FROM centros_custo WHERE ativo ORDER BY nome"),
    query<{ id: string; codigo: string; descricao: string; unidade: string; custo_referencia: number | null }>(
      "SELECT id, codigo, descricao, unidade, custo_referencia::float custo_referencia FROM est_itens WHERE ativo ORDER BY codigo"),
    parametrosCompra(),
  ]);
  return { entidades: entidades.map((e) => ({ id: e.id, nome: e.nome_curto })), fornecedores, cotaveis: parceiros, centros, catalogo, parametros };
}

/** Pedidos ligados a uma requisição (para a página da requisição). */
export function pedidosDaRequisicao(requisicaoId: string) {
  return query<{ requisicao_item_id: string; pedido_id: string; numero: string; status: StatusPedido; quantidade: number }>(
    `SELECT pi.requisicao_item_id, p.id pedido_id, p.numero, p.status, pi.quantidade::float quantidade
     FROM cmp_pedido_itens pi JOIN cmp_pedidos p ON p.id = pi.pedido_id JOIN cmp_requisicao_itens ri ON ri.id = pi.requisicao_item_id
     WHERE ri.requisicao_id = $1 ORDER BY p.numero`, [requisicaoId]);
}

export async function pendenciasPedidos(u: Usuario) {
  const aprovar = await listarPedidos(u, { escopo: "aprovar" }).catch(() => []);
  let enviar = 0, devolvidos = 0;
  if (podeComprar(u)) {
    const r = await one<{ enviar: number; devolvidos: number }>(
      "SELECT COUNT(*) FILTER (WHERE status = 'aprovado')::int enviar, COUNT(*) FILTER (WHERE status = 'devolvido')::int devolvidos FROM cmp_pedidos WHERE entidade_id = ANY($1::uuid[])",
      [await idsEntidades(u)]);
    enviar = r?.enviar ?? 0;
    devolvidos = r?.devolvidos ?? 0;
  }
  return { aprovar: aprovar.length, valorAprovar: aprovar.reduce((a, p) => a + p.total, 0), enviar, devolvidos };
}

export const naturezaPadrao = async () => (await one<{ n: string | null }>("SELECT natureza_padrao_id n FROM cmp_parametros WHERE id"))?.n ?? null;

export async function salvarParametros(u: Usuario, d: ParametrosCompra & { natureza_padrao_id?: string | null }) {
  if (!permite(u.perfil, "cfg.config", "alcadas")) throw new ErroCompras("Só o administrador e a presidência alteram as regras de compra.");
  await transaction(async (c) => {
    await c.query(
      `UPDATE cmp_parametros SET cotacoes_minimas=$1, cotacao_a_partir_de=$2, pedido_direto_permitido=$3, pedido_direto_limite=$4, atualizado_em=now(), atualizado_por=$5,
         natureza_padrao_id=COALESCE($6, natureza_padrao_id) WHERE id`,
      [d.cotacoes_minimas, d.cotacao_a_partir_de, d.pedido_direto_permitido, d.pedido_direto_limite, u.id, d.natureza_padrao_id ?? null]);
    if (d.natureza_padrao_id) {
      const ok = await c.query("SELECT 1 FROM categorias WHERE id = $1 AND tipo = 'despesa' AND ativo", [d.natureza_padrao_id]);
      if (!ok.rowCount) throw new ErroCompras("A natureza padrão precisa ser uma despesa ativa.");
      await c.query("UPDATE pendencias_configuracao SET resolvida_em = now(), resolvida_por = $1, resolucao = 'Natureza padrão definida' WHERE chave = 'natureza_compras' AND resolvida_em IS NULL", [u.id]);
    }
    await c.query("INSERT INTO auditoria (usuario_id, acao, alvo, detalhes) VALUES ($1, 'compras.regras', 'cmp_parametros', $2)", [u.id, JSON.stringify(d)]);
  });
}
