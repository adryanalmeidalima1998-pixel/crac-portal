import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { one, query, transaction } from "./db";
import type { Usuario } from "./auth";
import { idsEntidades } from "./entidades";
import type { PoolClient } from "pg";
import { proximoNumero } from "./numeracao";
import { disponivelTravado, ErroEstoque, inserirMovimento, politicaCusto } from "./estoque";
import { criarRequisicao, RequisicaoEntrada } from "./compras/requisicoes";
import { hojeBR } from "@/lib/periodo";
import { permite, type Acao } from "@/lib/permissoes";
import { conferirDisponivel, mil } from "@/lib/estoque/regras";
import { conferirContagem, conferirDevolucao, custoVigente, diferenca, pendenteDevolucao, sugestaoReposicao, type Condicao, type PoliticaCusto } from "@/lib/estoque/gestao";

function exigir(u: Usuario, acao: Acao) {
  if (!permite(u.perfil, "est.estoque", acao)) throw new ErroEstoque(acao === "autorizar" ? "Só a presidência e o administrador autorizam ajuste de inventário." : "Seu perfil não pode fazer isso.");
}
const auditar = (c: { query: (s: string, p: unknown[]) => Promise<unknown> }, u: Usuario, acao: string, alvo: string, detalhes: object) =>
  c.query("INSERT INTO auditoria (usuario_id, acao, alvo, detalhes) VALUES ($1, $2, $3, $4)", [u.id, acao, alvo, JSON.stringify({ origem: "portal", ...detalhes })]);
const uuid = z.string().uuid();
const data = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data.");
const qtd = z.coerce.number().positive("Quantidade precisa ser maior que zero.").max(9_999_999);
const opc = (max: number) => z.string().trim().max(max).optional().nullable().transform((v) => v || null);

const FISICO = "SUM(CASE WHEN m.tipo IN ('entrada','ajuste_entrada') THEN m.quantidade ELSE -m.quantidade END)";

// ---------------------------------------------------------------- valor, mínimo e reposição

export type PosicaoItem = {
  id: string; codigo: string; descricao: string; unidade: string; categoria: string | null; uso: "consumo" | "emprestimo";
  estoque_minimo: number; estoque_maximo: number | null; fisico: number; reservado: number; disponivel: number; em_pedido: number; com_atletas: number;
  custo: number | null; valor: number; sugestao: number; abaixo: boolean;
};

/** Posição de cada item: saldo somado nos locais, custo vigente pela política do clube, valor, pedidos em aberto e reposição. */
export async function posicaoItens(): Promise<{ politica: PoliticaCusto; itens: PosicaoItem[] }> {
  const politica = await politicaCusto();
  const rows = await query<Omit<PosicaoItem, "custo" | "valor" | "sugestao" | "abaixo"> & { custo_medio: number | null; custo_referencia: number | null }>(
    `SELECT i.id, i.codigo, i.descricao, i.unidade, i.categoria, i.uso, i.estoque_minimo::float estoque_minimo, i.estoque_maximo::float estoque_maximo,
            i.custo_medio::float custo_medio, i.custo_referencia::float custo_referencia,
            COALESCE((SELECT ${FISICO} FROM est_movimentos m WHERE m.item_id = i.id), 0)::float fisico,
            COALESCE((SELECT SUM(quantidade) FROM est_reservas r WHERE r.item_id = i.id AND r.status = 'ativa'), 0)::float reservado,
            COALESCE((SELECT ${FISICO} FROM est_movimentos m WHERE m.item_id = i.id), 0)::float
              - COALESCE((SELECT SUM(quantidade) FROM est_reservas r WHERE r.item_id = i.id AND r.status = 'ativa'), 0)::float disponivel,
            COALESCE((SELECT SUM(GREATEST(pi.quantidade - pi.qtd_recebida, 0)) FROM cmp_pedido_itens pi JOIN cmp_pedidos p ON p.id = pi.pedido_id
                      WHERE pi.item_id = i.id AND p.status IN ('aguardando_aprovacao', 'aprovado', 'enviado') AND p.status_recebimento <> 'recebido'), 0)::float em_pedido,
            COALESCE((SELECT SUM(ei.quantidade) - COALESCE(SUM((SELECT SUM(d.quantidade) FROM est_kit_devolucoes d WHERE d.entrega_item_id = ei.id)), 0)
                      FROM est_kit_entrega_itens ei WHERE ei.item_id = i.id AND ei.uso = 'emprestimo'), 0)::float com_atletas
     FROM est_itens i WHERE i.ativo ORDER BY i.descricao`);
  const itens = rows.map((r) => {
    const custo = custoVigente(politica, r);
    const sugestao = sugestaoReposicao(r);
    return { ...r, custo, valor: Math.round(Math.max(0, r.fisico) * (custo ?? 0) * 100) / 100, sugestao, abaixo: mil(r.estoque_minimo) > 0 && mil(r.disponivel) < mil(r.estoque_minimo) };
  });
  return { politica, itens };
}

/** Valor do estoque por local (saldo físico do local pelo custo vigente do item). */
export async function valorPorLocal() {
  const politica = await politicaCusto();
  const rows = await query<{ local_id: string; local: string; item_id: string; fisico: number; custo_medio: number | null; custo_referencia: number | null }>(
    `SELECT l.id local_id, l.nome local, i.id item_id, ${FISICO}::float fisico, i.custo_medio::float custo_medio, i.custo_referencia::float custo_referencia
     FROM est_movimentos m JOIN est_itens i ON i.id = m.item_id JOIN est_locais l ON l.id = m.local_id WHERE i.ativo GROUP BY l.id, i.id`);
  const m = new Map<string, { local_id: string; local: string; itens: number; valor: number }>();
  for (const r of rows) {
    const x = m.get(r.local_id) ?? { local_id: r.local_id, local: r.local, itens: 0, valor: 0 };
    if (mil(r.fisico) > 0) { x.itens++; x.valor += r.fisico * (custoVigente(politica, r) ?? 0); }
    m.set(r.local_id, x);
  }
  return [...m.values()].map((x) => ({ ...x, valor: Math.round(x.valor * 100) / 100 })).sort((a, b) => b.valor - a.valor);
}

export async function painelEstoque(u: Usuario) {
  exigir(u, "ver");
  const hoje = hojeBR().iso;
  const [pos, locais, inventarios, perdas, emprestimos] = await Promise.all([
    posicaoItens(), valorPorLocal(),
    query<{ id: string; numero: string; local: string; status: string; aberto_em: string; itens: number; divergentes: number }>(
      `SELECT v.id, v.numero, l.nome local, v.status, to_char(v.aberto_em AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY') aberto_em,
              (SELECT COUNT(*) FROM est_inventario_itens x WHERE x.inventario_id = v.id)::int itens,
              (SELECT COUNT(*) FROM est_inventario_itens x WHERE x.inventario_id = v.id AND x.quantidade_contada IS NOT NULL AND x.quantidade_contada <> x.saldo_sistema)::int divergentes
       FROM est_inventarios v JOIN est_locais l ON l.id = v.local_id WHERE v.status IN ('contagem', 'aguardando') ORDER BY v.aberto_em`),
    query<{ motivo: string; qtd: number; valor: number }>(
      `SELECT COALESCE(m.motivo, 'ajuste') motivo, COUNT(*)::int qtd, COALESCE(SUM(m.quantidade * COALESCE(m.custo_unitario, 0)), 0)::float valor FROM est_movimentos m
       WHERE m.data_movimento >= date_trunc('month', $1::date)
         AND m.data_movimento < date_trunc('month', $1::date) + interval '1 month'
         AND ((m.origem_tipo = 'baixa' AND m.motivo IN ('perda', 'avaria', 'vencimento')) OR (m.origem_tipo = 'inventario' AND m.tipo = 'ajuste_saida'))
         AND NOT EXISTS (SELECT 1 FROM est_movimentos e WHERE e.estorno_de = m.id) GROUP BY 1`, [hoje]),
    query<{ qtd: number; atletas: number }>(
      `SELECT COUNT(*)::int qtd, COUNT(DISTINCT e.atleta_id)::int atletas FROM est_kit_entrega_itens ei JOIN est_kit_entregas e ON e.id = ei.entrega_id
       WHERE ei.uso = 'emprestimo' AND ei.quantidade > COALESCE((SELECT SUM(d.quantidade) FROM est_kit_devolucoes d WHERE d.entrega_item_id = ei.id), 0)`),
  ]);
  return {
    politica: pos.politica, itens: pos.itens, locais, inventarios, perdas, emprestimos: emprestimos[0],
    valorTotal: Math.round(pos.itens.reduce((a, i) => a + i.valor, 0) * 100) / 100,
    abaixo: pos.itens.filter((i) => i.abaixo),
  };
}

export async function definirPolitica(u: Usuario, p: PoliticaCusto) {
  exigir(u, "autorizar");
  if (p !== "medio" && p !== "referencia") throw new ErroEstoque("Política inválida.");
  await transaction(async (c) => {
    const ant = (await c.query<{ p: string }>("SELECT politica_custo p FROM est_parametros WHERE id FOR UPDATE")).rows[0]?.p;
    await c.query("UPDATE est_parametros SET politica_custo = $1, atualizado_por = $2, atualizado_em = now() WHERE id", [p, u.id]);
    await auditar(c, u, "estoque.politica_custo", "est_parametros", { de: ant, para: p });
  });
}

export const ReposicaoEntrada = z.object({
  area_id: uuid, data_necessidade: data, itens: z.array(z.object({ item_id: uuid, quantidade: qtd })).min(1, "Marque ao menos um item.").max(200), chave_envio: uuid,
});
/**
 * Transforma a sugestão de reposição numa requisição de compra (fluxo normal da Etapa 2: aprovação pela alçada,
 * pedido, cotação e recebimento). Quem tem o perfil de solicitar requisição pode gerar.
 */
export async function requisitarReposicao(u: Usuario, d: z.infer<typeof ReposicaoEntrada>) {
  exigir(u, "ver");
  const pos = (await posicaoItens()).itens;
  const ent = (await one<{ id: string }>("SELECT id FROM entidades WHERE nome_curto = 'CRAC'"))?.id;
  if (!ent) throw new ErroEstoque("Entidade CRAC não encontrada.");
  const itens = d.itens.map((x) => {
    const p = pos.find((i) => i.id === x.item_id);
    if (!p) throw new ErroEstoque("Item inativo ou inexistente.");
    return {
      item_id: p.id, descricao: `${p.codigo} · ${p.descricao}`, unidade: p.unidade, quantidade: x.quantidade, valor_unitario_estimado: p.custo,
      centro_custo_id: d.area_id, justificativa: `Reposição: disponível ${p.disponivel} ${p.unidade}, mínimo ${p.estoque_minimo}.`, data_necessidade: null,
      usar_estoque: false, local_atendimento_id: null,
    };
  });
  const id = await criarRequisicao(u, RequisicaoEntrada.parse({
    entidade_id: ent, area_id: d.area_id, data_necessidade: d.data_necessidade, prioridade: "normal",
    justificativa: "Reposição de itens abaixo do estoque mínimo (sugestão do almoxarifado).", itens, chave_envio: d.chave_envio,
  }), false);
  await transaction(async (c) => {
    await c.query("UPDATE cmp_requisicoes SET origem = 'reposicao' WHERE id = $1", [id]);
    await auditar(c, u, "estoque.reposicao", id, { itens: d.itens });
  });
  return id;
}

// ---------------------------------------------------------------- inventário

export const AbrirInventario = z.object({ local_id: uuid, incluir_zerados: z.boolean().default(false), observacao: opc(500), chave_envio: uuid });

/** Abre o inventário do local com a foto do saldo de cada item (a diferença é calculada contra essa foto). */
export async function abrirInventario(u: Usuario, d: z.infer<typeof AbrirInventario>) {
  exigir(u, "inventariar");
  const politica = await politicaCusto();
  return transaction(async (c) => {
    const ja = await c.query<{ id: string; numero: string }>("SELECT id, numero FROM est_inventarios WHERE chave_envio = $1", [d.chave_envio]);
    if (ja.rows[0]) return { ...ja.rows[0], repetido: true };
    if (!(await c.query("SELECT 1 FROM est_locais WHERE id = $1 AND ativo", [d.local_id])).rowCount) throw new ErroEstoque("Local inativo ou inexistente.");
    const aberto = await c.query<{ numero: string }>("SELECT numero FROM est_inventarios WHERE local_id = $1 AND status IN ('contagem', 'aguardando')", [d.local_id]);
    if (aberto.rows[0]) throw new ErroEstoque(`Já existe o inventário ${aberto.rows[0].numero} em andamento neste local.`);
    const numero = await proximoNumero(c, "INV", Number(hojeBR().iso.slice(0, 4)));
    const id = (await c.query<{ id: string }>("INSERT INTO est_inventarios (numero, local_id, observacao, aberto_por, chave_envio) VALUES ($1,$2,$3,$4,$5) RETURNING id",
      [numero, d.local_id, d.observacao, u.id, d.chave_envio])).rows[0].id;
    const itens = await c.query<{ id: string; fisico: number; custo_medio: number | null; custo_referencia: number | null }>(
      `SELECT i.id, COALESCE((SELECT ${FISICO} FROM est_movimentos m WHERE m.item_id = i.id AND m.local_id = $1), 0)::float fisico,
              i.custo_medio::float custo_medio, i.custo_referencia::float custo_referencia
       FROM est_itens i WHERE i.ativo`, [d.local_id]);
    let n = 0;
    for (const it of itens.rows) {
      if (!d.incluir_zerados && mil(it.fisico) === 0) continue;
      await c.query("INSERT INTO est_inventario_itens (inventario_id, item_id, saldo_sistema, custo_unitario) VALUES ($1,$2,$3,$4)", [id, it.id, it.fisico, custoVigente(politica, it)]);
      n++;
    }
    if (!n) throw new ErroEstoque("Nenhum item com saldo neste local. Marque “incluir itens zerados” para contar mesmo assim.");
    await auditar(c, u, "estoque.inventario_abrir", numero, { local: d.local_id, itens: n });
    return { id, numero, repetido: false };
  });
}

export const Contagem = z.object({
  inventario_id: uuid,
  linhas: z.array(z.object({ item_id: uuid, quantidade: z.union([z.literal(""), z.null(), z.coerce.number().min(0).max(9_999_999)]).transform((v) => (v === "" ? null : v)), justificativa: opc(500) })).max(3000),
});
/** Grava a contagem (pode ser parcial e corrigida enquanto o inventário está em contagem). */
export async function registrarContagem(u: Usuario, d: z.infer<typeof Contagem>) {
  exigir(u, "inventariar");
  return transaction(async (c) => {
    const v = (await c.query<{ numero: string; status: string }>("SELECT numero, status FROM est_inventarios WHERE id = $1 FOR UPDATE", [d.inventario_id])).rows[0];
    if (!v) throw new ErroEstoque("Inventário não encontrado.");
    if (v.status !== "contagem") throw new ErroEstoque("A contagem já foi enviada: só volta a ser editada se for devolvida para recontagem.");
    let n = 0;
    for (const l of d.linhas) {
      const r = await c.query(
        `UPDATE est_inventario_itens SET quantidade_contada = $3, justificativa = $4, contado_por = $5, contado_em = now()
         WHERE inventario_id = $1 AND item_id = $2 AND (quantidade_contada IS DISTINCT FROM $3 OR justificativa IS DISTINCT FROM $4)`,
        [d.inventario_id, l.item_id, l.quantidade, l.justificativa, u.id]);
      n += r.rowCount ?? 0;
    }
    if (n) await auditar(c, u, "estoque.inventario_contar", v.numero, { linhas: n });
    return { alteradas: n };
  });
}

async function linhasInventario(c: PoolClient | null, id: string) {
  const sql = `SELECT x.item_id, i.codigo, i.descricao, i.unidade, x.saldo_sistema::float saldo_sistema, x.quantidade_contada::float quantidade_contada,
                      x.custo_unitario::float custo_unitario, x.justificativa, x.movimento_id, us.nome contado_por
               FROM est_inventario_itens x JOIN est_itens i ON i.id = x.item_id LEFT JOIN usuarios us ON us.id = x.contado_por
               WHERE x.inventario_id = $1 ORDER BY i.id`;
  type L = { item_id: string; codigo: string; descricao: string; unidade: string; saldo_sistema: number; quantidade_contada: number | null; custo_unitario: number | null; justificativa: string | null; movimento_id: string | null; contado_por: string | null };
  return c ? (await c.query<L>(sql, [id])).rows : query<L>(sql, [id]);
}

export async function enviarContagem(u: Usuario, id: string) {
  exigir(u, "inventariar");
  return transaction(async (c) => {
    const v = (await c.query<{ numero: string; status: string }>("SELECT numero, status FROM est_inventarios WHERE id = $1 FOR UPDATE", [id])).rows[0];
    if (!v || v.status !== "contagem") throw new ErroEstoque("Inventário não está em contagem.");
    const ls = await linhasInventario(c, id);
    const e = conferirContagem(ls.map((l) => ({ ...l, rotulo: `${l.codigo} ${l.descricao}` })));
    if (e) throw new ErroEstoque(e);
    const div = ls.filter((l) => diferenca(l).qtd !== 0);
    // Sem diferença, não há o que autorizar: fecha direto.
    if (!div.length) {
      await c.query("UPDATE est_inventarios SET status = 'ajustado', enviado_por = $2, enviado_em = now(), decidido_por = $2, decidido_em = now(), motivo_decisao = 'Contagem igual ao sistema' WHERE id = $1", [id, u.id]);
      await auditar(c, u, "estoque.inventario_fechar", v.numero, { divergencias: 0 });
      return { status: "ajustado", divergencias: 0 };
    }
    await c.query("UPDATE est_inventarios SET status = 'aguardando', enviado_por = $2, enviado_em = now() WHERE id = $1", [id, u.id]);
    await auditar(c, u, "estoque.inventario_enviar", v.numero, { divergencias: div.length, valor: div.reduce((a, l) => a + (diferenca(l).valor ?? 0), 0) });
    return { status: "aguardando", divergencias: div.length };
  });
}

/**
 * Decisão sobre a contagem: autorizar (gera os ajustes), devolver para recontagem ou cancelar. Quem autoriza não pode ser
 * quem enviou a contagem. O ajuste aplica a diferença contra a foto da abertura, então movimentos feitos durante a
 * contagem continuam valendo.
 */
export async function decidirInventario(u: Usuario, id: string, acao: "autorizar" | "recontar" | "cancelar", motivo: string | null) {
  exigir(u, "autorizar");
  const ents = await idsEntidades(u);
  return transaction(async (c) => {
    const v = (await c.query<{ numero: string; status: string; local_id: string; enviado_por: string | null }>(
      "SELECT v.numero, v.status, v.local_id, v.enviado_por FROM est_inventarios v JOIN est_locais l ON l.id=v.local_id WHERE v.id=$1 AND (l.entidade_id=ANY($2::uuid[]) OR $3::boolean) FOR UPDATE OF v", [id, ents, u.perfil === "admin"])).rows[0];
    if (!v) throw new ErroEstoque("Inventário não encontrado.");
    if (acao === "cancelar") {
      if (!["contagem", "aguardando"].includes(v.status)) throw new ErroEstoque("Inventário já encerrado.");
      if ((motivo ?? "").trim().length < 5) throw new ErroEstoque("Explique por que o inventário foi cancelado.");
      await c.query("UPDATE est_inventarios SET status = 'cancelado', decidido_por = $2, decidido_em = now(), motivo_decisao = $3 WHERE id = $1", [id, u.id, motivo!.trim().slice(0, 500)]);
      await auditar(c, u, "estoque.inventario_cancelar", v.numero, { motivo });
      return { status: "cancelado" };
    }
    if (v.status !== "aguardando") throw new ErroEstoque("A contagem ainda não foi enviada para autorização.");
    if (v.enviado_por === u.id || (acao === "autorizar" && (await c.query(
      "SELECT 1 FROM est_inventario_itens WHERE inventario_id = $1 AND contado_por = $2 LIMIT 1", [id, u.id],
    )).rows.length)) throw new ErroEstoque("A autorização precisa ser feita por outra pessoa com permissão.");
    if (acao === "recontar") {
      if ((motivo ?? "").trim().length < 5) throw new ErroEstoque("Diga o que deve ser recontado.");
      await c.query("UPDATE est_inventarios SET status = 'contagem', motivo_decisao = $2 WHERE id = $1", [id, motivo!.trim().slice(0, 500)]);
      await auditar(c, u, "estoque.inventario_recontar", v.numero, { motivo });
      return { status: "contagem" };
    }
    const ls = (await linhasInventario(c, id)).filter((l) => diferenca(l).qtd !== 0);
    const hoje = hojeBR().iso;
    for (const l of ls) {
      const q = diferenca(l).qtd!;
      const s = await disponivelTravado(c, l.item_id, v.local_id);
      if (q < 0 && mil(s.disponivel) + mil(q) < 0) throw new ErroEstoque(`${l.codigo}: o ajuste excede o saldo disponível (${s.disponivel}). Confira as reservas antes de autorizar.`);
      const mov = await inserirMovimento(c, u, {
        item_id: l.item_id, local_id: v.local_id, tipo: q > 0 ? "ajuste_entrada" : "ajuste_saida", quantidade: Math.abs(q), data_movimento: hoje, origem_tipo: "inventario",
        origem_id: id, motivo: q < 0 ? "ajuste" : null, custo_unitario: l.custo_unitario, observacao: `${v.numero}: ${l.justificativa ?? ""}`.slice(0, 500), chave_envio: randomUUID(),
      });
      await c.query("UPDATE est_inventario_itens SET movimento_id = $3 WHERE inventario_id = $1 AND item_id = $2", [id, l.item_id, mov.id]);
    }
    await c.query("UPDATE est_inventarios SET status = 'ajustado', decidido_por = $2, decidido_em = now(), motivo_decisao = $3 WHERE id = $1", [id, u.id, motivo?.trim() || null]);
    await auditar(c, u, "estoque.inventario_autorizar", v.numero, { motivo: motivo?.trim() || null, ajustes: ls.length, valor: ls.reduce((a, l) => a + (diferenca(l).valor ?? 0), 0) });
    return { status: "ajustado", ajustes: ls.length };
  });
}

export async function listarInventarios(u: Usuario) {
  exigir(u, "ver");
  return query<{ id: string; numero: string; local: string; status: string; aberto_em: string; aberto_por: string | null; decidido_por: string | null; itens: number; divergentes: number; valor_dif: number }>(
    `SELECT v.id, v.numero, l.nome local, v.status, to_char(v.aberto_em AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI') aberto_em, ua.nome aberto_por, ud.nome decidido_por,
            (SELECT COUNT(*) FROM est_inventario_itens x WHERE x.inventario_id = v.id)::int itens,
            (SELECT COUNT(*) FROM est_inventario_itens x WHERE x.inventario_id = v.id AND x.quantidade_contada IS NOT NULL AND x.quantidade_contada <> x.saldo_sistema)::int divergentes,
            COALESCE((SELECT SUM((x.quantidade_contada - x.saldo_sistema) * COALESCE(x.custo_unitario, 0)) FROM est_inventario_itens x WHERE x.inventario_id = v.id AND x.quantidade_contada IS NOT NULL), 0)::float valor_dif
     FROM est_inventarios v JOIN est_locais l ON l.id = v.local_id LEFT JOIN usuarios ua ON ua.id = v.aberto_por LEFT JOIN usuarios ud ON ud.id = v.decidido_por
     ORDER BY v.aberto_em DESC LIMIT 200`);
}

export async function obterInventario(u: Usuario, id: string) {
  exigir(u, "ver");
  if (!uuid.safeParse(id).success) return null;
  const v = await one<{ id: string; numero: string; local: string; local_id: string; status: string; observacao: string | null; aberto_em: string; aberto_por: string | null;
    enviado_em: string | null; enviado_por: string | null; enviado_por_id: string | null; decidido_em: string | null; decidido_por: string | null; motivo_decisao: string | null }>(
    `SELECT v.id, v.numero, l.nome local, l.id local_id, v.status, v.observacao,
            to_char(v.aberto_em AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI') aberto_em, ua.nome aberto_por,
            to_char(v.enviado_em AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI') enviado_em, ue.nome enviado_por, v.enviado_por enviado_por_id,
            to_char(v.decidido_em AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI') decidido_em, ud.nome decidido_por, v.motivo_decisao
     FROM est_inventarios v JOIN est_locais l ON l.id = v.local_id LEFT JOIN usuarios ua ON ua.id = v.aberto_por LEFT JOIN usuarios ue ON ue.id = v.enviado_por
     LEFT JOIN usuarios ud ON ud.id = v.decidido_por WHERE v.id = $1`, [id]);
  if (!v) return null;
  return { ...v, linhas: await linhasInventario(null, id) };
}

// ---------------------------------------------------------------- kits por atleta

export const KitForm = z.object({
  nome: z.string().trim().min(2, "Dê um nome ao kit.").max(80), descricao: opc(300),
  itens: z.array(z.object({ item_id: uuid, quantidade: qtd })).min(1, "Inclua ao menos um item.").max(50),
});
export async function criarKit(u: Usuario, d: z.infer<typeof KitForm>) {
  exigir(u, "cadastrar");
  if (new Set(d.itens.map((i) => i.item_id)).size !== d.itens.length) throw new ErroEstoque("Item repetido no kit.");
  return transaction(async (c) => {
    if ((await c.query("SELECT 1 FROM est_kits WHERE lower(nome) = lower($1)", [d.nome])).rowCount) throw new ErroEstoque("Já existe um kit com esse nome.");
    const id = (await c.query<{ id: string }>("INSERT INTO est_kits (nome, descricao, criado_por) VALUES ($1,$2,$3) RETURNING id", [d.nome, d.descricao, u.id])).rows[0].id;
    for (const i of d.itens) await c.query("INSERT INTO est_kit_itens (kit_id, item_id, quantidade) VALUES ($1,$2,$3)", [id, i.item_id, i.quantidade]);
    await auditar(c, u, "estoque.kit_criar", d.nome, { itens: d.itens.length });
    return id;
  });
}

export async function listarKits() {
  return query<{ id: string; nome: string; descricao: string | null; itens: { item_id: string; codigo: string; descricao: string; unidade: string; quantidade: number; uso: string }[] }>(
    `SELECT k.id, k.nome, k.descricao, COALESCE(json_agg(json_build_object('item_id', i.id, 'codigo', i.codigo, 'descricao', i.descricao, 'unidade', i.unidade,
            'quantidade', ki.quantidade::float, 'uso', i.uso) ORDER BY i.descricao) FILTER (WHERE i.id IS NOT NULL), '[]') itens
     FROM est_kits k LEFT JOIN est_kit_itens ki ON ki.kit_id = k.id LEFT JOIN est_itens i ON i.id = ki.item_id WHERE k.ativo GROUP BY k.id ORDER BY k.nome`);
}

export const EntregaKit = z.object({
  atleta_id: z.coerce.number().int().positive("Escolha o atleta."), kit_id: uuid.optional().nullable().or(z.literal("")).transform((v) => v || null),
  local_id: uuid, data_entrega: data, observacao: opc(500), chave_envio: uuid,
  itens: z.array(z.object({ item_id: uuid, quantidade: qtd })).min(1, "Inclua ao menos um item.").max(50),
});
/** Entrega ao atleta: uma saída por item (empréstimo ou consumo, pelo cadastro), com o atleta no movimento. */
export async function entregarKit(u: Usuario, d: z.infer<typeof EntregaKit>) {
  exigir(u, "entregar");
  if (new Set(d.itens.map((i) => i.item_id)).size !== d.itens.length) throw new ErroEstoque("Item repetido na entrega.");
  return transaction(async (c) => {
    const ja = await c.query<{ id: string; numero: string }>("SELECT id, numero FROM est_kit_entregas WHERE chave_envio = $1", [d.chave_envio]);
    if (ja.rows[0]) return { ...ja.rows[0], repetido: true };
    const at = (await c.query<{ nome: string }>("SELECT nome FROM squad WHERE id = $1 AND ativo", [d.atleta_id])).rows[0];
    if (!at) throw new ErroEstoque("Atleta inativo ou inexistente.");
    if (!(await c.query("SELECT 1 FROM est_locais WHERE id = $1 AND ativo", [d.local_id])).rowCount) throw new ErroEstoque("Local inativo ou inexistente.");
    const numero = await proximoNumero(c, "KT", Number(d.data_entrega.slice(0, 4)));
    const id = (await c.query<{ id: string }>(
      "INSERT INTO est_kit_entregas (numero, atleta_id, kit_id, local_id, data_entrega, observacao, chave_envio, entregue_por) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id",
      [numero, d.atleta_id, d.kit_id, d.local_id, d.data_entrega, d.observacao, d.chave_envio, u.id])).rows[0].id;
    for (const i of [...d.itens].sort((a, b) => a.item_id.localeCompare(b.item_id))) {
      const it = (await c.query<{ codigo: string; unidade: string; uso: "consumo" | "emprestimo"; controla_lote: boolean }>(
        "SELECT codigo, unidade, uso, controla_lote FROM est_itens WHERE id = $1 AND ativo", [i.item_id])).rows[0];
      if (!it) throw new ErroEstoque("Item inativo ou inexistente.");
      if (it.controla_lote) throw new ErroEstoque(`${it.codigo}: item com lote sai pela baixa com lote, não pelo kit.`);
      const s = await disponivelTravado(c, i.item_id, d.local_id);
      const e = conferirDisponivel(i.quantidade, s.disponivel, it.unidade);
      if (e) throw new ErroEstoque(`${it.codigo}: ${e}`);
      const mov = await inserirMovimento(c, u, {
        item_id: i.item_id, local_id: d.local_id, tipo: "saida", quantidade: i.quantidade, data_movimento: d.data_entrega, origem_tipo: "kit", origem_id: id,
        motivo: it.uso === "emprestimo" ? "emprestimo" : "consumo", destino_tipo: "atleta", destino_descricao: at.nome, atleta_id: d.atleta_id,
        observacao: `${numero}${d.observacao ? `: ${d.observacao}` : ""}`.slice(0, 500), chave_envio: randomUUID(),
      });
      await c.query("INSERT INTO est_kit_entrega_itens (entrega_id, item_id, uso, quantidade, movimento_id) VALUES ($1,$2,$3,$4,$5)", [id, i.item_id, it.uso, i.quantidade, mov.id]);
    }
    await auditar(c, u, "estoque.kit_entregar", numero, { atleta: d.atleta_id, itens: d.itens.length });
    return { id, numero, repetido: false };
  });
}

export const DevolucaoKit = z.object({
  entrega_item_id: uuid, quantidade: qtd, condicao: z.enum(["boa", "avariada", "perdida"]), local_id: uuid.optional().nullable().or(z.literal("")).transform((v) => v || null),
  data_devolucao: data, observacao: opc(500), chave_envio: uuid,
});
/** Devolução de empréstimo: em bom estado volta ao estoque (entrada de devolução); avariada ou perdida fica registrada. */
export async function devolverKit(u: Usuario, d: z.infer<typeof DevolucaoKit>) {
  exigir(u, "entregar");
  return transaction(async (c) => {
    const ei = (await c.query<{ id: string; entrega_id: string; numero: string; item_id: string; uso: "consumo" | "emprestimo"; quantidade: number; local_id: string; atleta_id: number; atleta: string }>(
      `SELECT ei.id, e.id entrega_id, e.numero, ei.item_id, ei.uso, ei.quantidade::float quantidade, e.local_id, e.atleta_id, s.nome atleta
       FROM est_kit_entrega_itens ei JOIN est_kit_entregas e ON e.id = ei.entrega_id JOIN squad s ON s.id = e.atleta_id WHERE ei.id = $1 FOR UPDATE OF ei`, [d.entrega_item_id])).rows[0];
    if (!ei) throw new ErroEstoque("Item da entrega não encontrado.");
    const ja = await c.query<{ id: string }>("SELECT id FROM est_kit_devolucoes WHERE chave_envio = $1 AND entrega_item_id = $2", [d.chave_envio, d.entrega_item_id]);
    if (ja.rows[0]) return { id: ja.rows[0].id, repetido: true };
    const dev = (await c.query<{ v: number }>("SELECT COALESCE(SUM(quantidade), 0)::float v FROM est_kit_devolucoes WHERE entrega_item_id = $1", [ei.id])).rows[0].v;
    const e = conferirDevolucao(ei.uso, ei.quantidade, dev, d.quantidade);
    if (e) throw new ErroEstoque(e);
    const local = d.local_id ?? ei.local_id;
    let movId: string | null = null;
    if (d.condicao === "boa") {
      if (!(await c.query("SELECT 1 FROM est_locais WHERE id = $1 AND ativo", [local])).rowCount) throw new ErroEstoque("Local inativo ou inexistente.");
      await disponivelTravado(c, ei.item_id, local);
      movId = (await inserirMovimento(c, u, {
        item_id: ei.item_id, local_id: local, tipo: "entrada", quantidade: d.quantidade, data_movimento: d.data_devolucao, origem_tipo: "devolucao", origem_id: ei.entrega_id,
        atleta_id: ei.atleta_id, destino_descricao: ei.atleta, observacao: `Devolução do ${ei.numero} (${ei.atleta})${d.observacao ? `: ${d.observacao}` : ""}`.slice(0, 500), chave_envio: randomUUID(),
      })).id;
    } else if ((d.observacao ?? "").length < 3) throw new ErroEstoque("Descreva a avaria ou a perda.");
    const id = (await c.query<{ id: string }>(
      `INSERT INTO est_kit_devolucoes (entrega_item_id, quantidade, condicao, local_id, movimento_id, data_devolucao, observacao, chave_envio, recebido_por)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
      [ei.id, d.quantidade, d.condicao, d.condicao === "boa" ? local : null, movId, d.data_devolucao, d.observacao, d.chave_envio, u.id])).rows[0].id;
    await auditar(c, u, `estoque.kit_devolver_${d.condicao}`, ei.numero, { item: ei.item_id, quantidade: d.quantidade, pendente: pendenteDevolucao(ei.uso, ei.quantidade, dev + d.quantidade) });
    return { id, repetido: false };
  });
}

export type LinhaKit = {
  entrega_id: string; numero: string; data_entrega: string; atleta_id: number; atleta: string; local: string; kit: string | null; entregue_por: string | null;
  entrega_item_id: string; item_id: string; codigo: string; descricao: string; unidade: string; uso: "consumo" | "emprestimo"; quantidade: number; devolvido: number; pendente: number;
  devolucoes: { data: string; quantidade: number; condicao: Condicao; observacao: string | null; recebido_por: string | null }[];
};
/** Histórico de entregas e devoluções (por atleta ou geral), com o que ainda está com cada atleta. */
export async function historicoKits(u: Usuario, f: { atleta?: number | null; pendentes?: boolean } = {}): Promise<LinhaKit[]> {
  exigir(u, "ver");
  const rows = await query<Omit<LinhaKit, "pendente">>(
    `SELECT e.id entrega_id, e.numero, e.data_entrega::text data_entrega, e.atleta_id, s.nome atleta, l.nome local, k.nome kit, ue.nome entregue_por,
            ei.id entrega_item_id, i.id item_id, i.codigo, i.descricao, i.unidade, ei.uso, ei.quantidade::float quantidade,
            COALESCE((SELECT SUM(d.quantidade) FROM est_kit_devolucoes d WHERE d.entrega_item_id = ei.id), 0)::float devolvido,
            COALESCE((SELECT json_agg(json_build_object('data', d.data_devolucao, 'quantidade', d.quantidade::float, 'condicao', d.condicao, 'observacao', d.observacao, 'recebido_por', ur.nome) ORDER BY d.criado_em)
                      FROM est_kit_devolucoes d LEFT JOIN usuarios ur ON ur.id = d.recebido_por WHERE d.entrega_item_id = ei.id), '[]') devolucoes
     FROM est_kit_entrega_itens ei JOIN est_kit_entregas e ON e.id = ei.entrega_id JOIN squad s ON s.id = e.atleta_id JOIN est_itens i ON i.id = ei.item_id
     JOIN est_locais l ON l.id = e.local_id LEFT JOIN est_kits k ON k.id = e.kit_id LEFT JOIN usuarios ue ON ue.id = e.entregue_por
     WHERE ($1::int IS NULL OR e.atleta_id = $1) ORDER BY e.data_entrega DESC, e.numero DESC, i.descricao LIMIT 2000`, [f.atleta ?? null]);
  const out = rows.map((r) => ({ ...r, pendente: pendenteDevolucao(r.uso, r.quantidade, r.devolvido) }));
  return f.pendentes ? out.filter((r) => r.pendente > 0) : out;
}

export async function opcoesKits() {
  const [atletas, itens, locais, kits, centros] = await Promise.all([
    query<{ id: number; nome: string; posicao: string | null }>("SELECT id, nome, posicao FROM squad WHERE ativo ORDER BY nome"),
    query<{ id: string; codigo: string; descricao: string; unidade: string; uso: string; controla_lote: boolean }>("SELECT id, codigo, descricao, unidade, uso, controla_lote FROM est_itens WHERE ativo ORDER BY descricao"),
    query<{ id: string; nome: string }>("SELECT id, nome FROM est_locais WHERE ativo ORDER BY nome"),
    listarKits(),
    query<{ id: string; nome: string; codigo: string | null }>("SELECT id, nome, codigo FROM centros_custo WHERE ativo ORDER BY codigo NULLS LAST, nome"),
  ]);
  return { atletas, itens, locais, kits, centros };
}

/** Trilha de auditoria do estoque (movimentos, inventário, kits, custo e reposição). */
export async function trilhaEstoque(u: Usuario, limite = 100) {
  exigir(u, "ver");
  return query<{ quando: string; usuario: string | null; acao: string; alvo: string; detalhes: Record<string, unknown> }>(
    `SELECT to_char(a.criado_em AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI') quando, us.nome usuario, a.acao, a.alvo, a.detalhes
     FROM auditoria a LEFT JOIN usuarios us ON us.id = a.usuario_id WHERE a.acao LIKE 'estoque.%' ORDER BY a.id DESC LIMIT $1`, [limite]);
}
