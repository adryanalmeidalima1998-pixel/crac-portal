import "server-only";
import type { PoolClient } from "pg";
import { z } from "zod";
import { one, query, transaction } from "../db";
import type { Usuario } from "../auth";
import { idsEntidades } from "../entidades";
import { ErroEstoque, disponivelTravado, inserirMovimento, transferirNaTransacao, estornarNaTransacao } from "../estoque";
import { criarRequisicao, enviarRequisicao, ErroCompras } from "../compras/requisicoes";
import { ErroNutricao, UUID, alocarFEFO, chaveDerivada, exigir, historico, hoje, lerHistorico, parametros, pode, saldos } from "./comum";
import { abastecimento, conferirProducao, necessidade, unidadesCompativeis, ORDEM_REFEICOES, REFEICOES } from "@/lib/nutricao/regras";
import type { TipoMov } from "@/lib/estoque/regras";

const opc = (max: number) => z.string().trim().max(max).optional().nullable().transform((v) => v || null);
const data = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida.");

// ---------------------------------------------------------------- fichas de preparo

export const FichaEntrada = z.object({
  nome: z.string().trim().min(2, "Dê um nome à ficha.").max(120),
  categoria: z.enum(["prato_principal", "guarnicao", "acompanhamento", "salada", "sobremesa", "bebida", "lanche", "outro"]),
  rendimento_porcoes: z.coerce.number().positive("Informe o rendimento em porções.").max(5000),
  porcao_g: z.union([z.literal(""), z.null(), z.undefined(), z.coerce.number().positive().max(5000)]).optional().transform((v) => (typeof v === "number" ? v : null)),
  modo_preparo: opc(8000),
  ativo: z.boolean().default(true),
  ingredientes: z.array(z.object({
    item_id: z.string().uuid("Escolha o item do Estoque."),
    quantidade: z.coerce.number().positive("Quantidade do ingrediente precisa ser maior que zero.").max(9_999_999),
    unidade: z.string().trim().min(1).max(10),
    observacao: opc(200),
  })).min(1, "Inclua ao menos um ingrediente.").max(100),
});
export type FichaEntrada = z.infer<typeof FichaEntrada>;

async function conferirIngredientes(c: PoolClient, ing: FichaEntrada["ingredientes"]) {
  if (new Set(ing.map((i) => i.item_id)).size !== ing.length) throw new ErroNutricao("O mesmo item aparece duas vezes na ficha.");
  const itens = new Map((await c.query<{ id: string; descricao: string; unidade: string }>("SELECT id, descricao, unidade FROM est_itens WHERE id = ANY($1::uuid[]) AND ativo", [ing.map((i) => i.item_id)])).rows.map((r) => [r.id, r]));
  for (const i of ing) {
    const it = itens.get(i.item_id);
    if (!it) throw new ErroNutricao("Ingrediente inativo ou fora do catálogo do Estoque.");
    if (!unidadesCompativeis(i.unidade, it.unidade)) throw new ErroNutricao(`${it.descricao}: a unidade "${i.unidade}" não converte para "${it.unidade}" (unidade do item no Estoque).`);
  }
}

export async function salvarFicha(u: Usuario, id: string | null, d: FichaEntrada) {
  exigir(u, "cardapio", "Só a nutrição cria e altera fichas de preparo.");
  return transaction(async (c) => {
    await conferirIngredientes(c, d.ingredientes);
    let fid = id;
    try {
      if (fid) {
        const r = await c.query("UPDATE nut_fichas SET nome=$2, categoria=$3, rendimento_porcoes=$4, porcao_g=$5, modo_preparo=$6, ativo=$7, atualizado_em=now() WHERE id=$1",
          [fid, d.nome, d.categoria, d.rendimento_porcoes, d.porcao_g, d.modo_preparo, d.ativo]);
        if (!r.rowCount) throw new ErroNutricao("Ficha não encontrada.");
        await c.query("DELETE FROM nut_ficha_ingredientes WHERE ficha_id = $1", [fid]);
      } else {
        fid = (await c.query<{ id: string }>("INSERT INTO nut_fichas (nome, categoria, rendimento_porcoes, porcao_g, modo_preparo, ativo, criado_por) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id",
          [d.nome, d.categoria, d.rendimento_porcoes, d.porcao_g, d.modo_preparo, d.ativo, u.id])).rows[0].id;
      }
    } catch (e) {
      if ((e as { code?: string }).code === "23505") throw new ErroNutricao("Já existe ficha com esse nome.");
      throw e;
    }
    for (const [n, i] of d.ingredientes.entries())
      await c.query("INSERT INTO nut_ficha_ingredientes (ficha_id, ordem, item_id, quantidade, unidade, observacao) VALUES ($1,$2,$3,$4,$5,$6)",
        [fid, n + 1, i.item_id, i.quantidade, i.unidade, i.observacao]);
    await historico(c, u, "ficha", fid!, id ? "editar" : "criar", { nome: d.nome, rendimento: d.rendimento_porcoes, ingredientes: d.ingredientes.length });
    return fid!;
  });
}

export type Ficha = {
  id: string; nome: string; categoria: string; rendimento_porcoes: number; porcao_g: number | null; modo_preparo: string | null; ativo: boolean;
  ingredientes: { item_id: string; codigo: string; descricao: string; quantidade: number; unidade: string; unidade_item: string; observacao: string | null; custo_referencia: number | null }[];
};
export async function listarFichas(u: Usuario, f: { inativas?: boolean } = {}) {
  exigir(u, "ver");
  return query<Ficha>(
    `SELECT f.id, f.nome, f.categoria, f.rendimento_porcoes::float rendimento_porcoes, f.porcao_g::float porcao_g, f.modo_preparo, f.ativo,
            COALESCE(json_agg(json_build_object('item_id', i.id, 'codigo', i.codigo, 'descricao', i.descricao, 'quantidade', fi.quantidade::float, 'unidade', fi.unidade,
              'unidade_item', i.unidade, 'observacao', fi.observacao, 'custo_referencia', i.custo_referencia::float) ORDER BY fi.ordem) FILTER (WHERE fi.ficha_id IS NOT NULL), '[]') ingredientes
     FROM nut_fichas f LEFT JOIN nut_ficha_ingredientes fi ON fi.ficha_id = f.id LEFT JOIN est_itens i ON i.id = fi.item_id
     ${f.inativas ? "" : "WHERE f.ativo"} GROUP BY f.id ORDER BY f.nome`);
}
export async function obterFicha(u: Usuario, id: string) {
  if (!UUID.test(id)) return null;
  return (await listarFichas(u, { inativas: true })).find((f) => f.id === id) ?? null;
}
export const itensDoCatalogo = () => query<{ id: string; codigo: string; descricao: string; unidade: string; categoria: string | null; controla_lote: boolean; controla_validade: boolean }>(
  "SELECT id, codigo, descricao, unidade, categoria, controla_lote, controla_validade FROM est_itens WHERE ativo ORDER BY descricao");

// ---------------------------------------------------------------- cardápios

export const CardapioEntrada = z.object({
  data,
  publico: z.enum(["profissional", "base", "comissao", "funcionarios", "geral"]),
  observacao: opc(1000),
  refeicoes: z.array(z.object({
    tipo: z.enum(["cafe", "almoco", "lanche", "jantar", "ceia", "pre_treino", "pos_treino"]),
    horario: z.string().regex(/^\d{2}:\d{2}$/).optional().nullable().or(z.literal("")).transform((v) => v || null),
    porcoes_previstas: z.coerce.number().int().min(1, "Porções previstas: mínimo 1.").max(5000),
    preparos: z.array(z.object({ ficha_id: z.string().uuid("Escolha a ficha."), porcoes: z.coerce.number().int().min(1).max(5000) })).min(1, "Cada refeição precisa de ao menos uma ficha de preparo."),
  })).min(1, "Inclua ao menos uma refeição.").max(7),
  chave_envio: z.string().uuid(),
});
export type CardapioEntrada = z.infer<typeof CardapioEntrada>;

async function gravarRefeicoes(c: PoolClient, cardapioId: string, refs: CardapioEntrada["refeicoes"]) {
  if (new Set(refs.map((r) => r.tipo)).size !== refs.length) throw new ErroNutricao("A mesma refeição aparece duas vezes no cardápio.");
  const fichas = refs.flatMap((r) => r.preparos.map((p) => p.ficha_id));
  const ok = (await c.query("SELECT id FROM nut_fichas WHERE id = ANY($1::uuid[]) AND ativo", [[...new Set(fichas)]])).rowCount ?? 0;
  if (ok < new Set(fichas).size) throw new ErroNutricao("Ficha de preparo inativa ou inexistente.");
  // Refeições já confirmadas não mudam (a produção delas está registrada).
  const confirmadas = (await c.query<{ tipo: string }>(
    "SELECT r.tipo FROM nut_refeicoes r JOIN nut_producoes p ON p.refeicao_id = r.id AND p.estornada_em IS NULL WHERE r.cardapio_id = $1", [cardapioId])).rows.map((x) => x.tipo);
  if (confirmadas.length) throw new ErroNutricao(`${confirmadas.map((t) => REFEICOES[t]).join(", ")} já teve o preparo confirmado: estorne a confirmação antes de alterar o cardápio.`);
  await c.query("DELETE FROM nut_refeicoes WHERE cardapio_id = $1", [cardapioId]);
  for (const r of refs) {
    const id = (await c.query<{ id: string }>("INSERT INTO nut_refeicoes (cardapio_id, tipo, horario, porcoes_previstas) VALUES ($1,$2,$3,$4) RETURNING id",
      [cardapioId, r.tipo, r.horario, r.porcoes_previstas])).rows[0].id;
    for (const p of r.preparos) {
      if (r.preparos.filter((x) => x.ficha_id === p.ficha_id).length > 1) throw new ErroNutricao(`${REFEICOES[r.tipo]}: a mesma ficha aparece duas vezes.`);
      await c.query("INSERT INTO nut_refeicao_preparos (refeicao_id, ficha_id, porcoes) VALUES ($1,$2,$3)", [id, p.ficha_id, p.porcoes]);
    }
  }
}

export async function salvarCardapio(u: Usuario, id: string | null, d: CardapioEntrada) {
  exigir(u, "cardapio", "Só a nutrição monta cardápios.");
  return transaction(async (c) => {
    if (!id) {
      const ja = (await c.query<{ id: string }>("SELECT id FROM nut_cardapios WHERE chave_envio = $1", [d.chave_envio])).rows[0];
      if (ja) return ja.id;
    }
    let cid = id;
    try {
      if (cid) {
        const k = (await c.query<{ status: string }>("SELECT status FROM nut_cardapios WHERE id = $1 FOR UPDATE", [cid])).rows[0];
        if (!k) throw new ErroNutricao("Cardápio não encontrado.");
        if (k.status === "cancelado") throw new ErroNutricao("Cardápio cancelado não é alterado.");
        await c.query("UPDATE nut_cardapios SET data=$2, publico=$3, observacao=$4, atualizado_em=now() WHERE id=$1", [cid, d.data, d.publico, d.observacao]);
      } else {
        cid = (await c.query<{ id: string }>("INSERT INTO nut_cardapios (data, publico, observacao, chave_envio, criado_por) VALUES ($1,$2,$3,$4,$5) RETURNING id",
          [d.data, d.publico, d.observacao, d.chave_envio, u.id])).rows[0].id;
      }
    } catch (e) {
      if ((e as { code?: string }).code === "23505") throw new ErroNutricao("Já existe cardápio para este público nesta data.");
      throw e;
    }
    await gravarRefeicoes(c, cid!, d.refeicoes);
    await historico(c, u, "cardapio", cid!, id ? "editar" : "criar", { data: d.data, publico: d.publico, refeicoes: d.refeicoes.map((r) => `${r.tipo}:${r.porcoes_previstas}`) });
    return cid!;
  });
}

export async function mudarStatusCardapio(u: Usuario, id: string, para: "publicado" | "rascunho" | "cancelado", motivo: string | null) {
  exigir(u, "cardapio", "Só a nutrição publica cardápios.");
  await transaction(async (c) => {
    const k = (await c.query<{ status: string }>("SELECT status FROM nut_cardapios WHERE id = $1 FOR UPDATE", [id])).rows[0];
    if (!k) throw new ErroNutricao("Cardápio não encontrado.");
    if (k.status === para) return;
    if (k.status === "cancelado") throw new ErroNutricao("Cardápio cancelado não volta.");
    if (para === "cancelado" && (motivo ?? "").trim().length < 5) throw new ErroNutricao("Explique o motivo do cancelamento.");
    if (para !== "publicado") {
      const conf = await c.query("SELECT 1 FROM nut_refeicoes r JOIN nut_producoes p ON p.refeicao_id = r.id AND p.estornada_em IS NULL WHERE r.cardapio_id = $1", [id]);
      if (conf.rowCount) throw new ErroNutricao("Há preparo confirmado neste cardápio: estorne a confirmação antes.");
    }
    await c.query("UPDATE nut_cardapios SET status = $2, publicado_em = CASE WHEN $2 = 'publicado' THEN now() ELSE publicado_em END, publicado_por = CASE WHEN $2 = 'publicado' THEN $3::uuid ELSE publicado_por END, atualizado_em = now() WHERE id = $1",
      [id, para, u.id]);
    await historico(c, u, "cardapio", id, para === "publicado" ? "publicar" : para === "cancelado" ? "cancelar" : "despublicar", { de: k.status, para, motivo });
  });
}

type LinhaNecessidade = { refeicao_id: string; tipo: string; cardapio_id: string; publico: string; ficha: string; rendimento: number; porcoes: number;
  item_id: string; codigo: string; descricao: string; unidade_item: string; quantidade: number; unidade: string; custo_referencia: number | null; controla_lote: boolean };
const SQL_NEC = `
  SELECT r.id refeicao_id, r.tipo, k.id cardapio_id, k.publico, f.nome ficha, f.rendimento_porcoes::float rendimento, rp.porcoes,
         i.id item_id, i.codigo, i.descricao, i.unidade unidade_item, fi.quantidade::float quantidade, fi.unidade, i.custo_referencia::float custo_referencia, i.controla_lote
  FROM nut_cardapios k JOIN nut_refeicoes r ON r.cardapio_id = k.id JOIN nut_refeicao_preparos rp ON rp.refeicao_id = r.id
  JOIN nut_fichas f ON f.id = rp.ficha_id JOIN nut_ficha_ingredientes fi ON fi.ficha_id = f.id JOIN est_itens i ON i.id = fi.item_id`;

/** Necessidade por refeição e item (na unidade do item do Estoque). */
function somarNecessidades(l: LinhaNecessidade[]) {
  const porRef = new Map<string, Map<string, { item_id: string; codigo: string; descricao: string; unidade: string; previsto: number; custo_referencia: number | null; controla_lote: boolean }>>();
  for (const x of l) {
    const m = porRef.get(x.refeicao_id) ?? new Map();
    const atual = m.get(x.item_id) ?? { item_id: x.item_id, codigo: x.codigo, descricao: x.descricao, unidade: x.unidade_item, previsto: 0, custo_referencia: x.custo_referencia, controla_lote: x.controla_lote };
    atual.previsto = Math.round((atual.previsto + necessidade(x.quantidade, x.unidade, x.unidade_item, x.rendimento, x.porcoes)) * 1000) / 1000;
    m.set(x.item_id, atual);
    porRef.set(x.refeicao_id, m);
  }
  return porRef;
}

export async function listarCardapios(u: Usuario, f: { de?: string | null; ate?: string | null; status?: string | null } = {}) {
  exigir(u, "ver");
  const p: unknown[] = [];
  const w: string[] = [];
  // A cozinha vê só o que foi publicado.
  if (!pode(u, "cardapio")) w.push("k.status = 'publicado'");
  else if (f.status && /^[a-z]+$/.test(f.status)) { p.push(f.status); w.push(`k.status = $${p.length}`); } else w.push("k.status <> 'cancelado'");
  if (f.de && /^\d{4}-\d{2}-\d{2}$/.test(f.de)) { p.push(f.de); w.push(`k.data >= $${p.length}`); }
  if (f.ate && /^\d{4}-\d{2}-\d{2}$/.test(f.ate)) { p.push(f.ate); w.push(`k.data <= $${p.length}`); }
  return query<{ id: string; data: string; publico: string; status: string; refeicoes: { tipo: string; porcoes: number; confirmada: boolean }[]; observacao: string | null }>(
    `SELECT k.id, to_char(k.data,'YYYY-MM-DD') data, k.publico, k.status, k.observacao,
            COALESCE(json_agg(json_build_object('tipo', r.tipo, 'porcoes', r.porcoes_previstas,
              'confirmada', EXISTS (SELECT 1 FROM nut_producoes pr WHERE pr.refeicao_id = r.id AND pr.estornada_em IS NULL))) FILTER (WHERE r.id IS NOT NULL), '[]') refeicoes
     FROM nut_cardapios k LEFT JOIN nut_refeicoes r ON r.cardapio_id = k.id ${w.length ? "WHERE " + w.join(" AND ") : ""}
     GROUP BY k.id ORDER BY k.data DESC, k.publico LIMIT 500`, p);
}

export async function obterCardapio(u: Usuario, id: string) {
  exigir(u, "ver");
  if (!UUID.test(id)) return null;
  const k = await one<{ id: string; data: string; publico: string; status: string; observacao: string | null; publicado_em: string | null }>(
    "SELECT id, to_char(data,'YYYY-MM-DD') data, publico, status, observacao, to_char(publicado_em AT TIME ZONE 'America/Sao_Paulo','DD/MM/YYYY HH24:MI') publicado_em FROM nut_cardapios WHERE id = $1", [id]);
  if (!k || (k.status !== "publicado" && !pode(u, "cardapio"))) return null;
  const [refs, preparos, linhas, hist] = await Promise.all([
    query<{ id: string; tipo: string; horario: string | null; porcoes_previstas: number; confirmada: boolean }>(
      `SELECT r.id, r.tipo, to_char(r.horario,'HH24:MI') horario, r.porcoes_previstas,
              EXISTS (SELECT 1 FROM nut_producoes p WHERE p.refeicao_id = r.id AND p.estornada_em IS NULL) confirmada
       FROM nut_refeicoes r WHERE r.cardapio_id = $1`, [id]),
    query<{ refeicao_id: string; ficha_id: string; ficha: string; categoria: string; porcoes: number }>(
      "SELECT rp.refeicao_id, f.id ficha_id, f.nome ficha, f.categoria, rp.porcoes FROM nut_refeicao_preparos rp JOIN nut_fichas f ON f.id = rp.ficha_id JOIN nut_refeicoes r ON r.id = rp.refeicao_id WHERE r.cardapio_id = $1 ORDER BY f.categoria, f.nome", [id]),
    query<LinhaNecessidade>(`${SQL_NEC} WHERE k.id = $1`, [id]),
    lerHistorico("cardapio", id),
  ]);
  const nec = somarNecessidades(linhas);
  refs.sort((a, b) => ORDEM_REFEICOES.indexOf(a.tipo) - ORDEM_REFEICOES.indexOf(b.tipo));
  return {
    ...k, historico: hist, pode_editar: pode(u, "cardapio") && k.status !== "cancelado",
    refeicoes: refs.map((r) => ({ ...r, preparos: preparos.filter((p) => p.refeicao_id === r.id), ingredientes: [...(nec.get(r.id)?.values() ?? [])].sort((a, b) => a.descricao.localeCompare(b.descricao)) })),
  };
}

// ---------------------------------------------------------------- operação do dia e abastecimento

/** Quanto já está em requisição (não cancelada) aberta pela cozinha para o dia e ainda não chegou. */
export async function emCompraDoDia(dia: string, fim=dia, entidade?:string, client?:PoolClient) {
  const ler = client ? async <T extends import("pg").QueryResultRow>(sql:string,params: unknown[]) => (await client.query<T>(sql,params)).rows : query;
  const r = await ler<{ item_id: string; pedido: number; recebido: number }>(
    `SELECT ri.item_id, SUM(ri.qtd_compra)::float pedido,
            COALESCE(SUM((SELECT SUM(rci.quantidade * rci.fator_conversao) FROM cmp_pedido_itens pi JOIN cmp_recebimento_itens rci ON rci.pedido_item_id = pi.id
                            JOIN cmp_recebimentos rc ON rc.id = rci.recebimento_id AND rc.status = 'confirmado' WHERE pi.requisicao_item_id = ri.id)), 0)::float recebido
     FROM nut_requisicoes nr JOIN cmp_requisicoes rq ON rq.id = nr.requisicao_id JOIN cmp_requisicao_itens ri ON ri.requisicao_id = rq.id
     WHERE nr.data <= $2::date AND (nr.data >= $1::date OR EXISTS (
       SELECT 1 FROM nut_historico h WHERE h.acao='previsao_periodo' AND h.alvo_tipo='abastecimento'
       AND h.alvo_id=rq.id::text AND h.detalhes->>'fim' >= to_char($1::date,'YYYY-MM-DD')))
       AND ($3::uuid IS NULL OR rq.entidade_id=$3) AND rq.status NOT IN ('cancelada','recusada','concluida')
       AND ri.item_id IS NOT NULL GROUP BY ri.item_id`, [dia,fim,entidade??null]);
  return new Map(r.map((x) => [x.item_id, Math.max(0, Math.round((x.pedido - x.recebido) * 1000) / 1000)]));
}

/**
 * Tela da cozinha: refeições publicadas do dia, previsto x servido, ingredientes, saldo por local e a sugestão de
 * abastecimento (cozinha, depois almoxarifado, e compra só do que faltar), além do que foi consumido e perdido.
 */
export async function operacaoDoDia(u: Usuario, dia: string) {
  exigir(u, "ver");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) throw new ErroNutricao("Data inválida.");
  const prm = await parametros();
  const linhas = await query<LinhaNecessidade>(`${SQL_NEC} WHERE k.data = $1 AND k.status = 'publicado'`, [dia]);
  const refs = await query<{ id: string; tipo: string; horario: string | null; porcoes_previstas: number; publico: string; cardapio_id: string;
    producao: { id: string; porcoes_servidas: number; sobra_porcoes: number; sobra_destino: string | null; descarte_kg: number; observacao: string | null; confirmado_por: string; confirmado_em: string } | null;
    itens_producao: { item_id: string; descricao: string; unidade: string; previsto: number; consumo: number; perda: number; custo: number | null }[] }>(
    `SELECT r.id, r.tipo, to_char(r.horario,'HH24:MI') horario, r.porcoes_previstas, k.publico, k.id cardapio_id,
            (SELECT json_build_object('id', p.id, 'porcoes_servidas', p.porcoes_servidas, 'sobra_porcoes', p.sobra_porcoes, 'sobra_destino', p.sobra_destino,
               'descarte_kg', p.descarte_kg::float, 'observacao', p.observacao, 'confirmado_por', us.nome, 'confirmado_em', to_char(p.confirmado_em AT TIME ZONE 'America/Sao_Paulo','DD/MM HH24:MI'))
             FROM nut_producoes p LEFT JOIN usuarios us ON us.id = p.confirmado_por WHERE p.refeicao_id = r.id AND p.estornada_em IS NULL) producao,
            COALESCE((SELECT json_agg(json_build_object('item_id', pi.item_id, 'descricao', i.descricao, 'unidade', i.unidade, 'previsto', pi.previsto::float, 'consumo', pi.consumo::float,
               'perda', pi.perda::float, 'custo', pi.custo::float) ORDER BY i.descricao)
             FROM nut_producoes p JOIN nut_producao_itens pi ON pi.producao_id = p.id JOIN est_itens i ON i.id = pi.item_id WHERE p.refeicao_id = r.id AND p.estornada_em IS NULL), '[]') itens_producao
     FROM nut_refeicoes r JOIN nut_cardapios k ON k.id = r.cardapio_id WHERE k.data = $1 AND k.status = 'publicado'`, [dia]);
  refs.sort((a, b) => ORDEM_REFEICOES.indexOf(a.tipo) - ORDEM_REFEICOES.indexOf(b.tipo) || a.publico.localeCompare(b.publico));
  const nec = somarNecessidades(linhas);
  const itens = [...new Set(linhas.map((l) => l.item_id))];
  const locais = [prm.local_cozinha_id, prm.local_almoxarifado_id].filter(Boolean) as string[];
  const s = await saldos(itens, locais,dia);
  const ec = await emCompraDoDia(dia);
  // Abastecimento: só o que ainda vai ser preparado (refeições sem confirmação).
  const pend = new Map<string, { item_id: string; codigo: string; descricao: string; unidade: string; previsto: number; custo_referencia: number | null; controla_lote: boolean }>();
  for (const r of refs) {
    if (r.producao) continue;
    for (const i of nec.get(r.id)?.values() ?? []) {
      const a = pend.get(i.item_id) ?? { ...i, previsto: 0 };
      a.previsto = Math.round((a.previsto + i.previsto) * 1000) / 1000;
      pend.set(i.item_id, a);
    }
  }
  const sal = (item: string, local: string | null) => (local ? s.get(`${item}:${local}`)?.disponivel ?? 0 : 0);
  const abast = [...pend.values()].map((i) => ({
    ...i, cozinha: sal(i.item_id, prm.local_cozinha_id), almoxarifado: sal(i.item_id, prm.local_almoxarifado_id),
    ...abastecimento({ necessidade: i.previsto, cozinha: sal(i.item_id, prm.local_cozinha_id), almoxarifado: sal(i.item_id, prm.local_almoxarifado_id), emCompra: ec.get(i.item_id) ?? 0 }),
  })).sort((a, b) => a.descricao.localeCompare(b.descricao));
  const requisicoes = await query<{ id: string; numero: string; status: string; itens: number }>(
    `SELECT rq.id, rq.numero, rq.status, (SELECT COUNT(*) FROM cmp_requisicao_itens x WHERE x.requisicao_id = rq.id)::int itens
     FROM nut_requisicoes nr JOIN cmp_requisicoes rq ON rq.id = nr.requisicao_id WHERE nr.data = $1 ORDER BY rq.numero`, [dia]);
  return {
    dia, parametros: prm, abastecimento: abast, requisicoes,
    refeicoes: refs.map((r) => ({ ...r, ingredientes: [...(nec.get(r.id)?.values() ?? [])].map((i) => ({ ...i, cozinha: sal(i.item_id, prm.local_cozinha_id) })).sort((a, b) => a.descricao.localeCompare(b.descricao)) })),
    pode_produzir: pode(u, "producao"), pode_estornar: pode(u, "estornar"),
  };
}

const exigirLocais = (prm: Awaited<ReturnType<typeof parametros>>) => {
  if (!prm.local_cozinha_id || !prm.local_almoxarifado_id) throw new ErroNutricao("Configure os locais da cozinha e do almoxarifado em Nutrição > Configuração.");
  return { cozinha: prm.local_cozinha_id, almox: prm.local_almoxarifado_id };
};

/** Transfere do almoxarifado para a cozinha o que a sugestão indicar (ou quantidades informadas), por lote (FEFO) quando o item exige. */
export async function abastecerCozinha(u: Usuario, dia: string, itens: { item_id: string; quantidade: number }[], chave: string) {
  exigir(u, "producao", "Só a cozinha ou a nutrição abastecem a cozinha.");
  const prm = await parametros();
  const { cozinha, almox } = exigirLocais(prm);
  const validos = itens.filter((i) => Math.round(i.quantidade * 1000) > 0);
  if (!validos.length) throw new ErroNutricao("Nada a transferir.");
  return transaction(async (c) => {
    if ((await c.query("SELECT 1 FROM nut_historico WHERE chave = $1", [chave])).rowCount) return { repetido: true, transferencias: 0 };
    let n = 0;
    const feitos: { item: string; quantidade: number; unidade: string }[] = [];
    for (const i of validos) {
      const it = (await c.query<{ controla_lote: boolean; descricao: string; unidade: string }>("SELECT controla_lote, descricao, unidade FROM est_itens WHERE id = $1", [i.item_id])).rows[0];
      if (!it) throw new ErroNutricao("Item não encontrado.");
      await disponivelTravado(c, i.item_id, almox);
      const lotes = await alocarFEFO(c, i.item_id, almox, i.quantidade, it.controla_lote);
      for (const [k, l] of lotes.entries()) {
        try {
          await transferirNaTransacao(c, u, {
            item_id: i.item_id, de_local_id: almox, para_local_id: cozinha, quantidade: l.quantidade, lote: l.lote, data_movimento: hoje(),
            observacao: `Abastecimento da cozinha para ${dia.split("-").reverse().join("/")}`, chave_envio: chaveDerivada(chave, i.item_id, k),
          });
        } catch (e) {
          if (e instanceof ErroEstoque) throw new ErroNutricao(`${it.descricao}: ${e.message}`);
          throw e;
        }
        n++;
      }
      feitos.push({ item: it.descricao, quantidade: i.quantidade, unidade: it.unidade });
    }
    await historico(c, u, "abastecimento", dia, "transferir", { itens: feitos }, chave);
    return { repetido: false, transferencias: n };
  });
}

/** Abre requisição no fluxo de Compras só pelo que falta no clube (depois da cozinha e do almoxarifado). */
export async function requisitarFaltas(u: Usuario, dia: string, chave: string) {
  exigir(u, "producao", "Só a cozinha ou a nutrição pedem insumos.");
  const prm = await parametros();
  if (!prm.centro_custo_id) throw new ErroNutricao("Informe o centro de custo da alimentação em Nutrição > Configuração antes de pedir insumos.");
  const ja = await one<{ id: string; numero: string }>("SELECT id, numero FROM cmp_requisicoes WHERE chave_envio = $1", [chave]);
  if (ja) return { id: ja.id, numero: ja.numero, repetido: true, erro_envio: null as string | null };
  const op = await operacaoDoDia(u, dia);
  const faltas = op.abastecimento.filter((a) => a.comprar > 0);
  if (!faltas.length) throw new ErroNutricao("Não falta nada para comprar: o que falta na cozinha está no almoxarifado ou já em requisição.");
  const ents = await idsEntidades(u);
  const ent = (await one<{ id: string }>("SELECT id FROM entidades WHERE id = ANY($1::uuid[]) AND ativa ORDER BY tipo = 'clube' DESC, nome_curto LIMIT 1", [ents]))?.id;
  if (!ent) throw new ErroNutricao("Seu usuário não está vinculado a nenhuma entidade.");
  const dataNec = dia < hoje() ? hoje() : dia;
  let id: string;
  try {
    id = await criarRequisicao(u, {
      entidade_id: ent, area_id: prm.centro_custo_id, data_necessidade: dataNec,
      prioridade: dataNec <= hoje() ? "urgente" : "alta",
      justificativa: `Insumos da cozinha para ${dia.split("-").reverse().join("/")}: saldo que falta depois da cozinha e do almoxarifado (cardápios publicados).`,
      itens: faltas.map((f) => ({ item_id: f.item_id, descricao: f.descricao, unidade: f.unidade, quantidade: f.comprar, valor_unitario_estimado: f.custo_referencia,
        centro_custo_id: prm.centro_custo_id!, justificativa: null, data_necessidade: null, usar_estoque: false, local_atendimento_id: null })),
      chave_envio: chave,
    }, false);
  } catch (e) {
    if (e instanceof ErroCompras) throw new ErroNutricao(e.message);
    throw e;
  }
  await transaction(async (c) => {
    await c.query("INSERT INTO nut_requisicoes (data, requisicao_id, criado_por) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING", [dia, id, u.id]);
    await historico(c, u, "abastecimento", dia, "requisitar", { requisicao: id, itens: faltas.map((f) => ({ item: f.descricao, quantidade: f.comprar, unidade: f.unidade })) });
  });
  // Envio para aprovação no fluxo existente; se falhar (ex.: sem valor estimado), a requisição fica como rascunho para ajuste.
  let erro_envio: string | null = null;
  try { await enviarRequisicao(u, id); } catch (e) { erro_envio = e instanceof Error ? e.message : "Não foi possível enviar."; }
  const numero = (await one<{ numero: string }>("SELECT numero FROM cmp_requisicoes WHERE id = $1", [id]))!.numero;
  return { id, numero, repetido: false, erro_envio };
}

// ---------------------------------------------------------------- confirmação do preparo

export const ProducaoEntrada = z.object({
  porcoes_servidas: z.coerce.number().int().min(0).max(5000),
  sobra_porcoes: z.coerce.number().int().min(0).max(5000).default(0),
  sobra_destino: z.enum(["reaproveitada", "doada", "descartada"]).optional().nullable().or(z.literal("")).transform((v) => v || null),
  descarte_kg: z.coerce.number().min(0).max(9999).default(0),
  observacao: opc(1000),
  itens: z.array(z.object({ item_id: z.string().uuid(), consumo: z.coerce.number().min(0).max(9_999_999), perda: z.coerce.number().min(0).max(9_999_999).default(0) })).min(1),
  chave: z.string().uuid(),
});
export type ProducaoEntrada = z.infer<typeof ProducaoEntrada>;

/**
 * Confirma o preparo: baixa no local da cozinha pelo consumo real (motivo consumo, setor = centro de custo da
 * alimentação) e, à parte, a perda de insumo (motivo perda). Sobras e descarte de comida pronta são registro,
 * sem nova baixa. Uma confirmação por refeição: a mesma chave reenviada não baixa de novo.
 */
export async function confirmarPreparo(u: Usuario, refeicaoId: string, d: ProducaoEntrada) {
  exigir(u, "producao", "Só a cozinha ou a nutrição confirmam o preparo.");
  if (d.sobra_porcoes > 0 && !d.sobra_destino) throw new ErroNutricao("Informe o destino da sobra.");
  const prm = await parametros();
  const { cozinha } = exigirLocais(prm);
  if (!prm.centro_custo_id) throw new ErroNutricao("Informe o centro de custo da alimentação em Nutrição > Configuração antes de confirmar.");
  return transaction(async (c) => {
    const ja = (await c.query<{ id: string }>("SELECT id FROM nut_producoes WHERE chave = $1", [d.chave])).rows[0];
    if (ja) return { id: ja.id, repetido: true };
    if (!UUID.test(refeicaoId)) throw new ErroNutricao("Refeição não encontrada.");
    const r = (await c.query<{ id: string; tipo: string; data: string; status: string }>(
      "SELECT r.id, r.tipo, to_char(k.data,'YYYY-MM-DD') data, k.status FROM nut_refeicoes r JOIN nut_cardapios k ON k.id = r.cardapio_id WHERE r.id = $1 FOR UPDATE OF r", [refeicaoId])).rows[0];
    if (!r || r.status !== "publicado") throw new ErroNutricao("Refeição de cardápio não publicado.");
    if (r.data > hoje()) throw new ErroNutricao("O preparo só é confirmado no dia da refeição (ou depois).");
    const outra = (await c.query<{ quem: string | null; quando: string }>(
      "SELECT us.nome quem, to_char(p.confirmado_em AT TIME ZONE 'America/Sao_Paulo','DD/MM HH24:MI') quando FROM nut_producoes p LEFT JOIN usuarios us ON us.id = p.confirmado_por WHERE p.refeicao_id = $1 AND p.estornada_em IS NULL", [refeicaoId])).rows[0];
    if (outra) throw new ErroNutricao(`Este preparo já foi confirmado por ${outra.quem ?? "alguém"} em ${outra.quando}. Para corrigir, estorne a confirmação.`);
    const nec = somarNecessidades((await c.query<LinhaNecessidade>(`${SQL_NEC} WHERE r.id = $1`, [refeicaoId])).rows).get(refeicaoId) ?? new Map();
    for (const i of d.itens) if (!nec.has(i.item_id)) throw new ErroNutricao("Item que não está nas fichas desta refeição.");
    if (new Set(d.itens.map((i) => i.item_id)).size !== d.itens.length) throw new ErroNutricao("Item repetido.");
    // Trava o saldo de cada item na cozinha e confere consumo + perda.
    const conf: { item: string; consumo: number; perda: number; saldo: number; unidade: string }[] = [];
    for (const i of d.itens) {
      const s = await disponivelTravado(c, i.item_id, cozinha);
      const n = nec.get(i.item_id)!;
      conf.push({ item: n.descricao, consumo: i.consumo, perda: i.perda, saldo: s.disponivel, unidade: n.unidade });
    }
    const erro = conferirProducao(conf);
    if (erro) throw new ErroNutricao(erro);
    const pid = (await c.query<{ id: string }>(
      `INSERT INTO nut_producoes (refeicao_id, porcoes_servidas, sobra_porcoes, sobra_destino, descarte_kg, observacao, chave, confirmado_por) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
      [refeicaoId, d.porcoes_servidas, d.sobra_porcoes, d.sobra_destino, d.descarte_kg, d.observacao, d.chave, u.id])).rows[0].id;
    const desc = `${REFEICOES[r.tipo]} de ${r.data.split("-").reverse().join("/")}`;
    for (const i of d.itens) {
      const n = nec.get(i.item_id)!;
      for (const [tipo, q] of [["consumo", i.consumo], ["perda", i.perda]] as const) {
        if (Math.round(q * 1000) <= 0) continue;
        const lotes = await alocarFEFO(c, i.item_id, cozinha, q, n.controla_lote);
        for (const [k, l] of lotes.entries())
          await inserirMovimento(c, u, {
            item_id: i.item_id, local_id: cozinha, tipo: "saida", quantidade: l.quantidade, data_movimento: hoje(), origem_tipo: "baixa", origem_id: pid,
            motivo: tipo, destino_tipo: "setor", destino_centro_custo_id: prm.centro_custo_id, lote: l.lote, validade: l.validade, custo_unitario: n.custo_referencia,
            observacao: `${tipo === "consumo" ? "Consumo" : "Perda de insumo"} no preparo: ${desc}`, chave_envio: chaveDerivada(d.chave, i.item_id, tipo, k),
          });
      }
      await c.query("INSERT INTO nut_producao_itens (producao_id, item_id, previsto, consumo, perda, custo) VALUES ($1,$2,$3,$4,$5,$6)",
        [pid, i.item_id, n.previsto, i.consumo, i.perda, n.custo_referencia != null ? Math.round(i.consumo * n.custo_referencia * 100) / 100 : null]);
    }
    await historico(c, u, "producao", refeicaoId, "confirmar", {
      producao: pid, refeicao: desc, porcoes_servidas: d.porcoes_servidas, sobra_porcoes: d.sobra_porcoes, sobra_destino: d.sobra_destino, descarte_kg: d.descarte_kg,
      itens: d.itens.map((i) => ({ item: nec.get(i.item_id)!.descricao, previsto: nec.get(i.item_id)!.previsto, consumo: i.consumo, perda: i.perda })),
    }, d.chave);
    return { id: pid, repetido: false };
  });
}

/** Estorno da confirmação: grava os movimentos opostos das baixas, marca a confirmação e libera uma nova. */
export async function estornarPreparo(u: Usuario, producaoId: string, motivo: string, chave: string) {
  exigir(u, "estornar", "Só a nutrição estorna a confirmação do preparo.");
  if (motivo.trim().length < 5) throw new ErroNutricao("Explique o motivo do estorno.");
  return transaction(async (c) => {
    if ((await c.query("SELECT 1 FROM nut_historico WHERE chave = $1", [chave])).rowCount) return { repetido: true };
    if (!UUID.test(producaoId)) throw new ErroNutricao("Confirmação não encontrada.");
    const p = (await c.query<{ refeicao_id: string; estornada_em: string | null }>("SELECT refeicao_id, estornada_em FROM nut_producoes WHERE id = $1 FOR UPDATE", [producaoId])).rows[0];
    if (!p) throw new ErroNutricao("Confirmação não encontrada.");
    if (p.estornada_em) throw new ErroNutricao("Esta confirmação já foi estornada.");
    const movs = (await c.query<{ id: string; numero: string; item_id: string; local_id: string; tipo: TipoMov; quantidade: number; lote: string | null; validade: string | null }>(
      `SELECT m.id, m.numero, m.item_id, m.local_id, m.tipo, m.quantidade::float quantidade, m.lote, to_char(m.validade,'YYYY-MM-DD') validade
       FROM est_movimentos m WHERE m.origem_tipo = 'baixa' AND m.origem_id = $1 AND NOT EXISTS (SELECT 1 FROM est_movimentos e WHERE e.estorno_de = m.id) FOR UPDATE`, [producaoId])).rows;
    for (const m of movs) await estornarNaTransacao(c, u, m, `Estorno do preparo: ${motivo.trim()}`, chaveDerivada(chave, m.id));
    await c.query("UPDATE nut_producoes SET estornada_em = now(), estornada_por = $2, motivo_estorno = $3 WHERE id = $1", [producaoId, u.id, motivo.trim().slice(0, 500)]);
    await historico(c, u, "producao", p.refeicao_id, "estornar", { producao: producaoId, motivo: motivo.trim(), movimentos: movs.map((m) => m.numero) }, chave);
    return { repetido: false };
  });
}

export const historicoDoDia = (dia: string) => query<{ acao: string; alvo_tipo: string; detalhes: Record<string, unknown>; usuario: string | null; quando: string }>(
  `SELECT h.acao, h.alvo_tipo, h.detalhes, us.nome usuario, to_char(h.criado_em AT TIME ZONE 'America/Sao_Paulo', 'DD/MM HH24:MI') quando
   FROM nut_historico h LEFT JOIN usuarios us ON us.id = h.usuario_id
   WHERE (h.alvo_tipo = 'abastecimento' AND h.alvo_id = $1::text)
      OR (h.alvo_tipo = 'producao' AND h.alvo_id IN (SELECT r.id::text FROM nut_refeicoes r JOIN nut_cardapios k ON k.id = r.cardapio_id WHERE k.data = $1::date))
   ORDER BY h.id DESC LIMIT 200`, [dia]);

export async function salvarParametros(u: Usuario, d: { local_cozinha_id: string; local_almoxarifado_id: string; local_suplementos_id: string; centro_custo_id: string | null }) {
  exigir(u, "configurar", "Só a nutrição, a presidência e o administrador configuram a Nutrição.");
  if (d.local_cozinha_id === d.local_almoxarifado_id) throw new ErroNutricao("Cozinha e almoxarifado precisam ser locais diferentes.");
  await transaction(async (c) => {
    const n = (await c.query("SELECT 1 FROM est_locais WHERE id = ANY($1::uuid[]) AND ativo", [[d.local_cozinha_id, d.local_almoxarifado_id, d.local_suplementos_id]])).rowCount ?? 0;
    if (n < new Set([d.local_cozinha_id, d.local_almoxarifado_id, d.local_suplementos_id]).size) throw new ErroNutricao("Local inativo ou inexistente.");
    if (d.centro_custo_id && !(await c.query("SELECT 1 FROM centros_custo WHERE id = $1 AND ativo", [d.centro_custo_id])).rowCount) throw new ErroNutricao("Centro de custo inativo.");
    const antes = (await c.query("SELECT local_cozinha_id, local_almoxarifado_id, local_suplementos_id, centro_custo_id FROM nut_parametros WHERE id")).rows[0];
    await c.query(`INSERT INTO nut_parametros (id, local_cozinha_id, local_almoxarifado_id, local_suplementos_id, centro_custo_id, atualizado_por, atualizado_em) VALUES (true,$1,$2,$3,$4,$5,now())
                   ON CONFLICT (id) DO UPDATE SET local_cozinha_id=$1, local_almoxarifado_id=$2, local_suplementos_id=$3, centro_custo_id=$4, atualizado_por=$5, atualizado_em=now()`,
      [d.local_cozinha_id, d.local_almoxarifado_id, d.local_suplementos_id, d.centro_custo_id, u.id]);
    await historico(c, u, "parametros", null, "salvar", { antes, depois: d });
    if (d.centro_custo_id)
      await c.query("UPDATE pendencias_configuracao SET resolvida_em = now(), resolvida_por = $1, resolucao = 'Centro de custo da alimentação definido na Nutrição.' WHERE chave = 'centro_alimentacao' AND resolvida_em IS NULL", [u.id]);
  });
}

/** Pendências da Nutrição para "Minhas pendências" (só o que o perfil faz). */
export async function pendenciasNutricao(u: Usuario) {
  if (!pode(u, "ver")) return null;
  const out = { abastecer_hoje: 0, comprar_hoje: 0, preparos_hoje: 0, dispensacoes: 0, rascunhos: 0 };
  const data = hoje();
  if (pode(u, "cardapio"))
    out.rascunhos = (await one<{ n: number }>(
      "SELECT COUNT(*)::int n FROM nut_cardapios WHERE status = 'rascunho' AND data BETWEEN $1::date AND ($1::date + 7)", [data],
    ))?.n ?? 0;
  if (pode(u, "producao")) {
    const op = await operacaoDoDia(u, data);
    out.abastecer_hoje = op.abastecimento.filter((a) => a.transferir > 0).length;
    out.comprar_hoje = op.abastecimento.filter((a) => a.comprar > 0).length;
    out.preparos_hoje = op.refeicoes.filter((r) => !r.producao).length;
  }
  if (pode(u, "dispensar")) out.dispensacoes = Number((await one<{ n: string }>("SELECT COUNT(*) n FROM nut_dispensacoes WHERE status = 'pendente'"))!.n);
  return out;
}
