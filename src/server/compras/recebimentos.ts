import "server-only";
import { verificarPedidoFonte } from "../finance/fontes";
import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { z } from "zod";
import { one, query, transaction } from "../db";
import type { Usuario } from "../auth";
import { idsEntidades } from "../entidades";
import { proximoNumero } from "../numeracao";
import { disponivelTravado, ErroEstoque, estornarNaTransacao, inserirMovimento } from "../estoque";

import { ErroCompras } from "./requisicoes";
import { hojeBR } from "@/lib/periodo";
import { permite } from "@/lib/permissoes";

import {
  conferirLoteValidade, conferirRecebimento, mil, normalizarDocumento, qtdEstoque, rotuloDocumento, saldoAReceber, statusRecebimento,
  type TipoDocumento, type TipoMov,
} from "@/lib/estoque/regras";

const UUID = /^[0-9a-f-]{36}$/i;
const dataIso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida.");
const opc = (max: number) => z.string().trim().max(max).optional().nullable().transform((v) => v || null);

export const RecebimentoEntrada = z.object({
  pedido_id: z.string().uuid(),
  data_recebimento: dataIso,
  observacao: opc(1000),
  documento: z.object({
    municipio:z.string().trim().min(2).max(100).optional(),apresentacao:z.iso.date().optional(),
    tipo: z.enum(["nfe", "nfse", "nfce", "rpa", "recibo", "fatura", "outro"], { message: "Escolha o tipo do documento fiscal." }),
    numero: z.string().trim().min(1, "Informe o número do documento fiscal.").max(20).regex(/^[0-9A-Za-z-]+$/, "Número do documento: só letras, números e hífen."),
    serie: z.string().trim().max(5).regex(/^[0-9A-Za-z]*$/, "Série inválida.").optional().nullable().transform((v) => v || ""),
    chave_acesso: z.string().trim().optional().nullable().transform((v) => (v ? v.replace(/\D/g, "") : null))
      .refine((v) => v === null || v.length === 44, "A chave de acesso tem 44 dígitos."),
    data_emissao: dataIso,
    valor_total: z.coerce.number().multipleOf(0.01).positive("Informe o valor total do documento.").max(999_999_999),
  }),
  natureza_id: z.string().uuid().optional().nullable().or(z.literal("")).transform((v) => v || null),
  parcelas: z.array(z.object({ vencimento: dataIso, valor: z.coerce.number().positive() })).max(60).default([]),
  itens: z.array(z.object({
    pedido_item_id: z.string().uuid(),
    quantidade: z.coerce.number().min(0).max(9_999_999),
    item_id: z.string().uuid().optional().nullable().or(z.literal("")).transform((v) => v || null),
    local_id: z.string().uuid().optional().nullable().or(z.literal("")).transform((v) => v || null),
    fator_conversao: z.coerce.number().positive("Fator de conversão precisa ser maior que zero.").max(100_000).default(1),
    lote: opc(40),
    validade: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable().or(z.literal("")).transform((v) => v || null),
  })).min(1),
  chave_envio: z.string().uuid(),
});
export type RecebimentoEntrada = z.infer<typeof RecebimentoEntrada>;

const pode = (u: Usuario, natureza: string) =>
  natureza === "servico" ? permite(u.perfil, "cmp.pedidos", "receber") : permite(u.perfil, "est.estoque", "receber");

async function historicoPedido(c: PoolClient, u: Usuario, pedido: string, acao: string, status: string, detalhes: object, motivo: string | null = null) {
  await c.query("INSERT INTO cmp_pedido_historico (pedido_id, acao, de_status, para_status, motivo, detalhes, usuario_id) VALUES ($1,$2,$3,$3,$4,$5,$6)",
    [pedido, acao, status, motivo, JSON.stringify(detalhes), u.id]);
  await c.query("INSERT INTO auditoria (usuario_id, acao, alvo, detalhes) VALUES ($1, $2, (SELECT numero FROM cmp_pedidos WHERE id = $3), $4)",
    [u.id, `pedido.${acao}`, pedido, JSON.stringify(detalhes)]);
}

async function recalcularRecebimento(c: PoolClient, pedidoId: string) {
  const it = (await c.query<{ pedida: number; recebida: number }>(
    "SELECT quantidade::float pedida, qtd_recebida::float recebida FROM cmp_pedido_itens WHERE pedido_id = $1", [pedidoId])).rows;
  const st = statusRecebimento(it);
  await c.query("UPDATE cmp_pedidos SET status_recebimento = $2, atualizado_em = now() WHERE id = $1", [pedidoId, st]);
  return st;
}

/**
 * Documento fiscal pela identidade (entidade + fornecedor + tipo + número + série), travado na
 * transação. Se já existe, os dados precisam bater; se não, é criado.
 */
export async function documentoTravado(c: PoolClient, u: Usuario, entidade: string, fornecedor: string, d: RecebimentoEntrada["documento"]) {
  const n = normalizarDocumento(d.numero, d.serie);
  if(!n.numero)throw new ErroCompras("Documento sem identificação.")
  const mun=d.municipio?.trim().toUpperCase()??""
  const emit=(await c.query("SELECT documento FROM parceiros WHERE id=$1",[fornecedor])).rows[0]?.documento
  if(emit&&mun){
    await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))",[[emit,n.numero,n.serie,mun].join("/")])
    if((await c.query(`SELECT 1 FROM fin_documentos_fiscais f JOIN parceiros a ON a.id=f.fornecedor_id WHERE a.documento=$1 AND f.numero=$2 AND f.serie=$3 AND f.municipio=$4 AND (f.entidade_id<>$5 OR f.fornecedor_id<>$6 OR f.tipo<>$7)`,[emit,n.numero,n.serie,mun,entidade,fornecedor,d.tipo])).rowCount)throw new ErroCompras("Possível duplicidade de emissor, número, série e município.")
  }
  await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [`docfiscal:${entidade}:${fornecedor}:${d.tipo}:${n.numero}:${n.serie}`]);
  let doc = (await c.query<{ id: string; valor_total: number; data_emissao: string; chave_acesso: string | null; titulo_id: string | null; titulo_situacao: string }>(
    `SELECT id, valor_total::float valor_total, to_char(data_emissao, 'YYYY-MM-DD') data_emissao, chave_acesso, titulo_id, titulo_situacao
     FROM fin_documentos_fiscais WHERE entidade_id=$1 AND fornecedor_id=$2 AND tipo=$3 AND numero=$4 AND serie=$5 AND municipio=$6 FOR UPDATE`,
    [entidade, fornecedor, d.tipo, n.numero, n.serie,d.municipio?.trim().toUpperCase()??""])).rows[0];
  if (doc) {
    if (Math.round(doc.valor_total * 100) !== Math.round(d.valor_total * 100))
      throw new ErroCompras(`${rotuloDocumento({ tipo: d.tipo, ...n })} já foi registrada com valor total de ${brl(doc.valor_total)}. Confira o valor digitado.`);
    if (doc.data_emissao !== d.data_emissao) throw new ErroCompras(`${rotuloDocumento({ tipo: d.tipo, ...n })} já foi registrada com emissão em ${dataBR(doc.data_emissao)}.`);
    if (d.chave_acesso !== doc.chave_acesso) throw new ErroCompras("A chave de acesso não confere com a do documento já registrado.");
    return { ...doc, ...n, novo: false };
  }
  if (d.chave_acesso) {
    const outra = await c.query("SELECT 1 FROM fin_documentos_fiscais WHERE chave_acesso = $1", [d.chave_acesso]);
    if (outra.rowCount) throw new ErroCompras("Essa chave de acesso já pertence a outro documento (fornecedor, número ou série diferente).");
  }
  const r = await c.query<{ id: string }>(
    `INSERT INTO fin_documentos_fiscais (entidade_id, fornecedor_id, tipo, numero, serie, chave_acesso, data_emissao, valor_total, criado_por,municipio,apresentacao)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
    [entidade, fornecedor, d.tipo, n.numero, n.serie, d.chave_acesso, d.data_emissao, d.valor_total, u.id,d.municipio?.trim().toUpperCase()??"",d.apresentacao??hojeBR().iso]);
  doc = { id: r.rows[0].id, valor_total: d.valor_total, data_emissao: d.data_emissao, chave_acesso: d.chave_acesso, titulo_id: null, titulo_situacao: "pendente" };
  return { ...doc, ...n, novo: true };
}

/**
 * Recebimento no pedido: confere o saldo a receber de cada item, dá entrada no estoque (material com
 * cadastro) ou registra o aceite (serviço). A central fiscal libera o título após conferência.
 */
export async function registrarRecebimento(u: Usuario, d: RecebimentoEntrada) {
  if (!permite(u.perfil, "est.estoque", "receber") && !permite(u.perfil, "cmp.pedidos", "receber")) throw new ErroCompras("Seu perfil não registra recebimentos.");
  const ents = await idsEntidades(u);
  return transaction(async (c) => {
    const p = (await c.query<{ id: string; numero: string; status: string; entidade_id: string; fornecedor_id: string; fornecedor: string; natureza: string; total: number }>(
      `SELECT p.id, p.numero, p.status, p.entidade_id, p.fornecedor_id, COALESCE(pa.nome_fantasia, pa.nome) fornecedor, p.natureza, p.total::float total
       FROM cmp_pedidos p JOIN parceiros pa ON pa.id = p.fornecedor_id WHERE p.id = $1 FOR UPDATE OF p`, [d.pedido_id])).rows[0];
    if (!p || !ents.includes(p.entidade_id)) throw new ErroCompras("Pedido não encontrado.");
    if (!pode(u, p.natureza)) throw new ErroCompras(p.natureza === "servico" ? "O aceite de serviço é feito por Compras." : "A entrada de material é feita pelo almoxarifado.");
    // Mesmo formulário reenviado (depois de conferir quem é e o pedido travado): devolve o que já foi gravado.
    const ja = await c.query<{ id: string; numero: string }>("SELECT id, numero FROM cmp_recebimentos WHERE chave_envio = $1 AND pedido_id = $2", [d.chave_envio, p.id]);
    if (ja.rows[0]) return { ...ja.rows[0], titulo: null as string | null, titulo_da_nota: null as string | null, titulo_situacao: null as string | null, repetido: true };
    if (p.status !== "aprovado" && p.status !== "enviado") throw new ErroCompras("Só pedido aprovado recebe entrega.");
    if (d.data_recebimento > hojeBR().iso) throw new ErroCompras("A data do recebimento não pode ser futura.");

    const itensPed = new Map((await c.query<{ id: string; ordem: number; descricao: string; unidade: string; quantidade: number; qtd_recebida: number; item_id: string | null;
      valor_liquido: number; requisicao_item_id: string | null }>(
      `SELECT id, ordem, descricao, unidade, quantidade::float quantidade, qtd_recebida::float qtd_recebida, item_id, valor_liquido::float valor_liquido, requisicao_item_id
       FROM cmp_pedido_itens WHERE pedido_id = $1 ORDER BY ordem FOR UPDATE`, [p.id])).rows.map((x) => [x.id, x]));
    const linhas = d.itens.filter((l) => mil(l.quantidade) > 0);
    for (const l of linhas) if (!itensPed.has(l.pedido_item_id)) throw new ErroCompras("Item fora deste pedido.");
    const erro = conferirRecebimento(linhas.map((l) => {
      const x = itensPed.get(l.pedido_item_id)!;
      return { rotulo: `Item ${x.ordem} (${x.descricao})`, pedida: x.quantidade, recebida: x.qtd_recebida, agora: l.quantidade };
    }));
    if (erro) throw new ErroCompras(erro);

    const pol=(await c.query("SELECT regra,ciencia, (decidido_em AT TIME ZONE 'America/Sao_Paulo')::date::text dia FROM cmp_pedidos WHERE id=$1",[p.id])).rows[0]
    const legado=!pol.regra&&(await c.query("SELECT t.id FROM fin_adiantamentos a JOIN fin_titulos t ON t.id=a.titulo_id WHERE a.pedido_id=$1 AND t.cancelado_em IS NULL FOR UPDATE OF t",[p.id])).rows[0]
    if(!legado){
    if(!pol.regra||p.status!=="enviado"||!pol.ciencia)throw new ErroCompras("Exige autorização prévia, envio e ciência do fornecedor.")
    if(d.documento.data_emissao<pol.dia||d.data_recebimento<pol.dia||d.documento.data_emissao>(d.documento.apresentacao??hojeBR().iso)||(d.documento.apresentacao??"")>hojeBR().iso)throw new ErroCompras("Confira as datas de autorização, entrega, emissão e apresentação.")
    if(d.documento.tipo==="nfe"&&!d.documento.chave_acesso)throw new ErroCompras("NF-e exige a chave de acesso antes de registrar a entrega.")
    if(!d.documento.municipio)throw new ErroCompras("Informe o município da nota.")
    }
    const doc = await documentoTravado(c, u, p.entidade_id, p.fornecedor_id, d.documento);
    const vinculos=(await c.query("SELECT DISTINCT pedido_id FROM cmp_recebimentos WHERE documento_fiscal_id=$1 AND status='confirmado'",[doc.id])).rows;
    if(vinculos.some(x=>x.pedido_id!==p.id))throw new ErroCompras("Documento vinculado a outro pedido. Confira a origem.");
    // Pedido classificado mantém natureza/valor aprovado; recebimentos parciais ocupam a mesma reserva.
    const rs=(await c.query("SELECT r.id,k.natureza_id FROM fin_fonte_rateios r JOIN fin_rubricas k ON k.id=r.rubrica_id WHERE r.pedido_id=$1",[p.id])).rows;
    {
      await verificarPedidoFonte(c,p.id);
      const padrao=(await c.query("SELECT natureza_padrao_id n FROM cmp_parametros WHERE id")).rows[0]?.n;
      if((doc.novo||!vinculos.length)&&rs.some(x=>x.natureza_id!==(d.natureza_id??padrao)))throw new ErroCompras("Natureza da nota incompatível com o rateio aprovado.");
      const anterior=(await c.query("SELECT COALESCE(sum(df.valor_total),0)::text total FROM fin_documentos_fiscais df WHERE df.id IN(SELECT documento_fiscal_id FROM cmp_recebimentos WHERE pedido_id=$1 AND status='confirmado')",[p.id])).rows[0].total;
      const completos=[...itensPed.values()].every(x=>mil(x.qtd_recebida+(linhas.find(l=>l.pedido_item_id===x.id)?.quantidade??0))===mil(x.quantidade));
      const total=Math.round((Number(anterior)+(vinculos.length?0:d.documento.valor_total))*100),aprovado=Math.round(p.total*100);
      if(total>aprovado||completos&&total!==aprovado)throw new ErroCompras("Recebimento diverge do valor rateado. Regularize antes de confirmar.");
    }
    if(doc.novo||!vinculos.length)await c.query("UPDATE fin_documentos_fiscais SET natureza_id=coalesce($2,(SELECT natureza_padrao_id FROM cmp_parametros WHERE id)) WHERE id=$1",[doc.id,d.natureza_id])
    if(!(await c.query("SELECT id FROM fin_documentos_fiscais WHERE id=$1 AND estado='pendente' AND natureza_id IS NOT NULL",[doc.id])).rowCount)throw new ErroCompras("Documento já processado ou sem natureza de despesa.")
    if(legado)await c.query("UPDATE fin_documentos_fiscais SET titulo_id=$2,titulo_situacao='gerado',estado='legado' WHERE id=$1",[doc.id,legado.id])
    const titulo=null as string|null
    const numero = await proximoNumero(c, "RE", Number(d.data_recebimento.slice(0, 4)));
    const rec = (await c.query<{ id: string }>(
      `INSERT INTO cmp_recebimentos (numero, pedido_id, documento_fiscal_id, tipo, data_recebimento, observacao, chave_envio, criado_por)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
      [numero, p.id, doc.id, p.natureza, d.data_recebimento, d.observacao, d.chave_envio, u.id])).rows[0].id;
    const hoje = hojeBR().iso;
    const movimentos: string[] = [];
    for (const l of linhas) {
      const x = itensPed.get(l.pedido_item_id)!;
      let itemId = p.natureza === "material" ? x.item_id ?? l.item_id : null;
      let mov: string | null = null;
      let local: string | null = null;
      if (itemId) {
        const it = (await c.query<{ id: string; controla_lote: boolean; controla_validade: boolean; unidade: string }>(
          "SELECT id, controla_lote, controla_validade, unidade FROM est_itens WHERE id = $1 AND ativo", [itemId])).rows[0];
        if (!it) throw new ErroCompras(`Item ${x.ordem}: item do catálogo inativo ou inexistente.`);
        if (!l.local_id) throw new ErroCompras(`Item ${x.ordem}: escolha o local de entrada.`);
        if (!(await c.query("SELECT 1 FROM est_locais WHERE id = $1 AND ativo AND entidade_id=$2", [l.local_id,p.entidade_id])).rowCount) throw new ErroCompras(`Item ${x.ordem}: local inativo.`);
        const e = conferirLoteValidade(it, l.lote, l.validade, hoje, true);
        if (e) throw new ErroCompras(`Item ${x.ordem}: ${e}`);
        // Mesma unidade no pedido e no estoque: fator 1. Unidades diferentes (ex.: caixa x unidade): vale o fator informado.
        const fator = it.unidade.toLowerCase() === x.unidade.toLowerCase() ? 1 : l.fator_conversao;
        const q = qtdEstoque(l.quantidade, fator);
        if (!(mil(q) > 0)) throw new ErroCompras(`Item ${x.ordem}: quantidade convertida inválida.`);
        await disponivelTravado(c, itemId, l.local_id);
        const custo = x.quantidade > 0 ? Math.round((x.valor_liquido / x.quantidade / fator) * 100) / 100 : null;
        const m = await inserirMovimento(c, u, {
          item_id: itemId, local_id: l.local_id, tipo: "entrada", quantidade: q, data_movimento: d.data_recebimento, origem_tipo: "recebimento_compra", origem_id: rec,
          custo_unitario: custo, chave_envio: randomUUID(), lote: l.lote, validade: l.validade,
          documento_ref: rotuloDocumento({ tipo: d.documento.tipo as TipoDocumento, numero: doc.numero, serie: doc.serie }), observacao: `${numero} · pedido ${p.numero}`,
        });
        mov = m.id; local = l.local_id;
        movimentos.push(m.numero);
        // Item livre ligado ao catálogo no recebimento: o pedido passa a apontar para ele.
        if (!x.item_id) await c.query("UPDATE cmp_pedido_itens SET item_id = $2 WHERE id = $1", [x.id, itemId]);
      } else itemId = null;
      await c.query(
        `INSERT INTO cmp_recebimento_itens (recebimento_id, pedido_item_id, quantidade, fator_conversao, item_id, local_id, lote, validade, movimento_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [rec, x.id, l.quantidade, l.fator_conversao, itemId, local, itemId ? l.lote : null, itemId ? l.validade : null, mov]);
      await c.query("UPDATE cmp_pedido_itens SET qtd_recebida = qtd_recebida + $2 WHERE id = $1", [x.id, l.quantidade]);
    }
    const st = await recalcularRecebimento(c, p.id);
    const sitRow = (await c.query<{ s: string; t: string | null }>(
      "SELECT d.titulo_situacao s, t.numero t FROM fin_documentos_fiscais d LEFT JOIN fin_titulos t ON t.id = d.titulo_id WHERE d.id = $1", [doc.id])).rows[0];
    const sit = sitRow.s;
    await historicoPedido(c, u, p.id, p.natureza === "servico" ? "aceite_servico" : "receber", p.status, {
      recebimento: numero, documento: rotuloDocumento({ tipo: d.documento.tipo as TipoDocumento, numero: doc.numero, serie: doc.serie }),
      titulo, titulo_situacao: sit, movimentos, situacao_recebimento: st,
    });
    return { id: rec, numero, titulo, titulo_da_nota: sitRow.t, titulo_situacao: sit, repetido: false };
  });
}

/**
 * Estorno do recebimento: volta o estoque (se o saldo ainda estiver lá), reduz o recebido no pedido e,
 * se nenhum outro recebimento usa o documento fiscal, cancela o título (bloqueia se já houve pagamento).
 */
export async function estornarRecebimento(u: Usuario, id: string, motivo: string) {
  if (!permite(u.perfil, "cmp.pedidos", "estornar")) throw new ErroCompras("Só a presidência ou o administrador estornam um recebimento.");
  const m = motivo.trim();
  if (m.length < 5) throw new ErroCompras("Explique o motivo do estorno.");
  const ents = await idsEntidades(u);
  return transaction(async (c) => {
    const r = (await c.query<{ id: string; numero: string; status: string; pedido_id: string; documento_fiscal_id: string | null }>(
      "SELECT id, numero, status, pedido_id, documento_fiscal_id FROM cmp_recebimentos WHERE id = $1 FOR UPDATE", [id])).rows[0];
    if (!r) throw new ErroCompras("Recebimento não encontrado.");
    const p = (await c.query<{ status: string; entidade_id: string }>("SELECT status, entidade_id FROM cmp_pedidos WHERE id = $1 FOR UPDATE", [r.pedido_id])).rows[0];
    if (!ents.includes(p.entidade_id)) throw new ErroCompras("Recebimento não encontrado.");
    if (r.status === "estornado") throw new ErroCompras("Este recebimento já foi estornado.");
    const itens = (await c.query<{ pedido_item_id: string; quantidade: number; movimento_id: string | null }>(
      "SELECT pedido_item_id, quantidade::float quantidade, movimento_id FROM cmp_recebimento_itens WHERE recebimento_id = $1", [id])).rows;
    const estornos: string[] = [];
    for (const it of itens) {
      if (it.movimento_id) {
        const o = (await c.query<{ id: string; numero: string; item_id: string; local_id: string; tipo: TipoMov; quantidade: number; lote: string | null; validade: string | null }>(
          `SELECT id, numero, item_id, local_id, tipo, quantidade::float quantidade, lote, to_char(validade, 'YYYY-MM-DD') validade FROM est_movimentos WHERE id = $1 FOR UPDATE`,
          [it.movimento_id])).rows[0];
        try {
          estornos.push((await estornarNaTransacao(c, u, o, `Estorno do recebimento ${r.numero}: ${m}`, randomUUID())).numero);
        } catch (e) {
          if (e instanceof ErroEstoque) throw new ErroCompras(e.message);
          throw e;
        }
      }
      await c.query("UPDATE cmp_pedido_itens SET qtd_recebida = qtd_recebida - $2 WHERE id = $1", [it.pedido_item_id, it.quantidade]);
    }
    await c.query("UPDATE cmp_recebimentos SET status='estornado', estornado_em=now(), estornado_por=$2, motivo_estorno=$3 WHERE id=$1", [id, u.id, m.slice(0, 500)]);
    let titulo: string | null = null;
    if (r.documento_fiscal_id) {
      if((await c.query("SELECT 1 FROM fin_documentos_fiscais WHERE id=$1 AND estado IN ('conferido','fechado') FOR UPDATE",[r.documento_fiscal_id])).rowCount)throw new ErroCompras("Regularize o documento na central fiscal antes de estornar a entrega.")
      const outros = await c.query("SELECT 1 FROM cmp_recebimentos WHERE documento_fiscal_id = $1 AND status = 'confirmado'", [r.documento_fiscal_id]);
      const doc = (await c.query<{ titulo_id: string | null }>("SELECT titulo_id FROM fin_documentos_fiscais WHERE id = $1 FOR UPDATE", [r.documento_fiscal_id])).rows[0];
      if (!outros.rowCount && doc.titulo_id && (await c.query("SELECT 1 FROM fin_adiantamentos WHERE titulo_id=$1",[doc.titulo_id])).rowCount) {
        await c.query("SELECT 1 FROM fin_titulos WHERE id=$1 FOR UPDATE",[doc.titulo_id]);
        await c.query("UPDATE fin_documentos_fiscais SET titulo_id=NULL,titulo_situacao='pendente' WHERE id=$1",[r.documento_fiscal_id]);
        if((await c.query(`SELECT 1 FROM fin_adiantamentos a WHERE a.titulo_id=$1 AND greatest(a.limite,coalesce((SELECT sum(valor_total) FROM fin_documentos_fiscais WHERE titulo_id=$1),0)) < (SELECT sum(b.valor) FROM fin_baixas b JOIN fin_parcelas p ON p.id=b.parcela_id WHERE p.titulo_id=$1 AND b.estornada_em IS NULL)`,[doc.titulo_id])).rowCount)throw new ErroCompras("Estorne primeiro a baixa excedente ao limite.");
      } else if (!outros.rowCount && doc.titulo_id) {
        const t = (await c.query<{ numero: string; ativas: number }>(
          `SELECT t.numero, (SELECT COUNT(*) FROM fin_baixas b JOIN fin_parcelas pc ON pc.id = b.parcela_id WHERE pc.titulo_id = t.id AND b.estornada_em IS NULL)::int ativas
           FROM fin_titulos t WHERE t.id = $1 FOR UPDATE`, [doc.titulo_id])).rows[0];
        if (t.ativas > 0) throw new ErroCompras(`O título ${t.numero} desta nota já tem pagamento. Estorne o pagamento no Financeiro antes de estornar o recebimento.`);
        await c.query("UPDATE fin_titulos SET cancelado_em = now(), cancelado_por = $2, motivo_cancelamento = $3, atualizado_em = now() WHERE id = $1",
          [doc.titulo_id, u.id, `Recebimento ${r.numero} estornado: ${m}`.slice(0, 500)]);
        await c.query("INSERT INTO auditoria (usuario_id, acao, alvo, detalhes) VALUES ($1, 'titulo.cancelar', $2, $3)", [u.id, t.numero, JSON.stringify({ recebimento: r.numero, motivo: m })]);
        await c.query("UPDATE fin_documentos_fiscais SET titulo_id = NULL, titulo_situacao = 'pendente' WHERE id = $1", [r.documento_fiscal_id]);
        titulo = t.numero;
      }
    }
    const st = await recalcularRecebimento(c, r.pedido_id);
    await historicoPedido(c, u, r.pedido_id, "estornar_recebimento", p.status, { recebimento: r.numero, estornos, titulo_cancelado: titulo, situacao_recebimento: st }, m);
    return { estornos, titulo_cancelado: titulo };
  });
}

// ---------------------------------------------------------------- consultas

export type ItemAReceber = {
  id: string; ordem: number; descricao: string; unidade: string; quantidade: number; qtd_recebida: number; saldo: number; item_id: string | null; codigo: string | null;
  unidade_estoque: string | null; controla_lote: boolean; controla_validade: boolean; requisicao: string | null; valor_liquido: number;
};

export async function itensDoPedidoParaReceber(pedidoId: string) {
  const r = await query<Omit<ItemAReceber, "saldo">>(
    `SELECT pi.id, pi.ordem, pi.descricao, pi.unidade, pi.quantidade::float quantidade, pi.qtd_recebida::float qtd_recebida, pi.item_id, ei.codigo, ei.unidade unidade_estoque,
            COALESCE(ei.controla_lote, false) controla_lote, COALESCE(ei.controla_validade, false) controla_validade, rq.numero requisicao, pi.valor_liquido::float valor_liquido
     FROM cmp_pedido_itens pi LEFT JOIN est_itens ei ON ei.id = pi.item_id LEFT JOIN cmp_requisicao_itens ri ON ri.id = pi.requisicao_item_id
     LEFT JOIN cmp_requisicoes rq ON rq.id = ri.requisicao_id WHERE pi.pedido_id = $1 ORDER BY pi.ordem`, [pedidoId]);
  return r.map((x) => ({ ...x, saldo: saldoAReceber(x.quantidade, x.qtd_recebida) }));
}

export type RecebimentoLinha = {
  id: string; numero: string; tipo: string; data_recebimento: string; status: string; usuario: string | null; criado_em: string; motivo_estorno: string | null;
  documento_id: string | null; documento: string | null; documento_valor: number | null; titulo_id: string | null; titulo: string | null; titulo_situacao: string | null;
  itens: { ordem: number; descricao: string; quantidade: number; unidade: string; local: string | null; lote: string | null; validade: string | null; movimento: string | null; movimento_id: string | null }[];
};

export async function recebimentosDoPedido(pedidoId: string) {
  return query<RecebimentoLinha>(
    `SELECT r.id, r.numero, r.tipo, to_char(r.data_recebimento, 'YYYY-MM-DD') data_recebimento, r.status, u.nome usuario,
            to_char(r.criado_em AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI') criado_em, r.motivo_estorno,
            df.id documento_id, CASE WHEN df.id IS NULL THEN NULL ELSE upper(df.tipo) || ' ' || df.numero || CASE WHEN df.serie <> '' THEN ' série ' || df.serie ELSE '' END END documento,
            df.valor_total::float documento_valor, t.id titulo_id, t.numero titulo, df.titulo_situacao,
            COALESCE((SELECT json_agg(json_build_object('ordem', pi.ordem, 'descricao', pi.descricao, 'quantidade', ri.quantidade, 'unidade', pi.unidade, 'local', l.nome,
                'lote', ri.lote, 'validade', ri.validade, 'movimento', m.numero, 'movimento_id', m.id) ORDER BY pi.ordem)
              FROM cmp_recebimento_itens ri JOIN cmp_pedido_itens pi ON pi.id = ri.pedido_item_id LEFT JOIN est_locais l ON l.id = ri.local_id
              LEFT JOIN est_movimentos m ON m.id = ri.movimento_id WHERE ri.recebimento_id = r.id), '[]') itens
     FROM cmp_recebimentos r LEFT JOIN usuarios u ON u.id = r.criado_por LEFT JOIN fin_documentos_fiscais df ON df.id = r.documento_fiscal_id
     LEFT JOIN fin_titulos t ON t.id = df.titulo_id
     WHERE r.pedido_id = $1 ORDER BY r.criado_em`, [pedidoId]);
}

/** Documentos fiscais já usados neste pedido (para a segunda entrega da mesma nota). */
export const documentosDoPedido = (pedidoId: string) =>
  query<{ id: string; municipio:string;tipo: TipoDocumento; numero: string; serie: string; chave_acesso: string | null; data_emissao: string; valor_total: number; titulo: string | null }>(
    `SELECT DISTINCT df.municipio,df.id, df.tipo, df.numero, df.serie, df.chave_acesso, to_char(df.data_emissao, 'YYYY-MM-DD') data_emissao, df.valor_total::float valor_total, t.numero titulo
     FROM cmp_recebimentos r JOIN fin_documentos_fiscais df ON df.id = r.documento_fiscal_id LEFT JOIN fin_titulos t ON t.id = df.titulo_id
     WHERE r.pedido_id = $1 AND r.status = 'confirmado'`, [pedidoId]);

/** Pedidos aprovados ou enviados com algo a receber, para quem recebe (almoxarifado) ou dá aceite (Compras). */
export async function pedidosAReceber(u: Usuario) {
  const material = permite(u.perfil, "est.estoque", "receber");
  const servico = permite(u.perfil, "cmp.pedidos", "receber");
  if (!material && !servico) return [];
  const naturezas = [...(material ? ["material"] : []), ...(servico ? ["servico"] : [])];
  return query<{ id: string; numero: string; fornecedor: string; natureza: string; status: string; status_recebimento: string; prazo_entrega: string | null; itens: number; total: number }>(
    `SELECT p.id, p.numero, COALESCE(pa.nome_fantasia, pa.nome) fornecedor, p.natureza, p.status, p.status_recebimento, to_char(p.prazo_entrega, 'YYYY-MM-DD') prazo_entrega,
            (SELECT COUNT(*) FROM cmp_pedido_itens i WHERE i.pedido_id = p.id AND i.qtd_recebida < i.quantidade)::int itens, p.total::float total
     FROM cmp_pedidos p JOIN parceiros pa ON pa.id = p.fornecedor_id
     WHERE p.status IN ('aprovado', 'enviado') AND p.status_recebimento <> 'recebido' AND p.natureza = ANY($2::text[]) AND p.entidade_id = ANY($1::uuid[])
     ORDER BY p.prazo_entrega NULLS LAST, p.numero`, [await idsEntidades(u), naturezas]);
}

export const naturezasDespesa = () => query<{ id: string; nome: string }>("SELECT id, nome FROM categorias WHERE tipo = 'despesa' AND ativo ORDER BY nome");

export async function documentoFiscal(id: string) {
  if (!UUID.test(id)) return null;
  return one<{ id: string; titulo_id: string | null }>("SELECT id, titulo_id FROM fin_documentos_fiscais WHERE id = $1", [id]);
}

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dataBR = (iso: string) => iso.split("-").reverse().join("/");
