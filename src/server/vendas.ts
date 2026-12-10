import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { PoolClient } from "pg";
import type { Usuario } from "./auth";
import { idsEntidades } from "./entidades";
import { transaction } from "./db";
import { inserirTitulo, NovoTitulo } from "./finance/titulos";
import {
  inserirMovimento,
  disponivelTravado,
  estornarNaTransacao,
} from "./estoque";
import { hojeBR } from "@/lib/periodo";
import {
  autorizar,
  campo,
  texto,
  id,
  dia,
  inteiro,
  auditar,
  ErroRotina,
} from "./rotinas";
export const rotinasVenda = ["socio", "bilheteria", "loja"] as const;
export type RotinaVenda = (typeof rotinasVenda)[number];
const preco = (f: FormData) =>
  z.coerce
    .number()
    .positive()
    .max(999999999)
    .multipleOf(0.01)
    .parse(campo(f, "preco"));
async function cancelar(c: PoolClient, u: Usuario, f: FormData, ent: string) {
  const venda = id(f, "venda"),
    motivo = texto(f, "motivo");
  const v = (
    await c.query(
      "SELECT * FROM com_vendas WHERE id=$1 AND entidade=$2 FOR UPDATE",
      [venda, ent],
    )
  ).rows[0];
  if (!v) throw new ErroRotina("Venda fora do acesso.");
  if (v.cancelada_em) return;
  if (v.titulo) {
    await c.query("SELECT id FROM fin_parcelas WHERE titulo_id=$1 FOR UPDATE", [
      v.titulo,
    ]);
    if (
      (
        await c.query(
          "SELECT 1 FROM fin_baixas b JOIN fin_parcelas p ON p.id=b.parcela_id WHERE p.titulo_id=$1 AND b.estornada_em IS NULL",
          [v.titulo],
        )
      ).rowCount
    )
      throw new ErroRotina(
        "O Financeiro precisa estornar o recebimento antes do cancelamento.",
      );
    await c.query(
      "UPDATE fin_titulos SET cancelado_em=now(),cancelado_por=$2,motivo_cancelamento=$3 WHERE id=$1",
      [v.titulo, u.id, motivo],
    );
  }
  if (v.movimento) {
    const m = (
      await c.query(
        "SELECT id,numero,item_id,local_id,tipo,quantidade::float,lote,validade::text FROM est_movimentos WHERE id=$1",
        [v.movimento],
      )
    ).rows[0];
    await estornarNaTransacao(
      c,
      u,
      m as Parameters<typeof estornarNaTransacao>[2],
      motivo,
      randomUUID(),
    );
  }
  await c.query(
    "UPDATE com_vendas SET cancelada_em=now(),motivo=$2 WHERE id=$1",
    [venda, motivo],
  );
  await auditar(c, u, "venda.cancelar", venda);
}
async function vender(c: PoolClient, u: Usuario, f: FormData, ent: string) {
  const tipo = z.enum(rotinasVenda).parse(campo(f, "tipo")),
    ref = id(f, "oferta"),
    pessoa = id(f, "parceiro"),
    venda = id(f, "chave");
  await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [
    venda,
  ]);
  if (
    (
      await c.query("SELECT id FROM com_vendas WHERE id=$1 AND entidade=$2", [
        venda,
        ent,
      ])
    ).rowCount
  )
    return;
  const quantidade = tipo === "socio" ? 1 : inteiro(f, "quantidade"),
    cortesia = tipo === "bilheteria" && campo(f, "cortesia") === "on";
  const hoje = hojeBR().iso;
  let oferta,
    movimento: string | null = null,
    inicio: string | null = null,
    fim: string | null = null;
  if (tipo === "bilheteria") {
    oferta = (
      await c.query(
        "SELECT s.*,e.nome evento FROM com_setores s JOIN com_eventos e ON e.id=s.evento WHERE s.id=$1 AND e.entidade=$2 FOR UPDATE OF s",
        [ref, ent],
      )
    ).rows[0];
    if (!oferta) throw new ErroRotina("Setor inválido.");
    const vendidos = (
      await c.query(
        "SELECT coalesce(sum(quantidade),0)::int total FROM com_vendas WHERE setor=$1 AND cancelada_em IS NULL",
        [ref],
      )
    ).rows[0].total;
    if (vendidos + quantidade > oferta.capacidade)
      throw new ErroRotina("Capacidade insuficiente no setor.");
  } else if (tipo === "socio") {
    oferta = (
      await c.query(
        "SELECT * FROM com_planos WHERE id=$1 AND entidade=$2 FOR SHARE",
        [ref, ent],
      )
    ).rows[0];
    if (!oferta) throw new ErroRotina("Plano inválido.");
    await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [
      "socio:" + ent + pessoa,
    ]);
    const periodo = (
      await c.query(
        `WITH base AS (SELECT greatest($3::date,coalesce(max(fim),$3::date)) d FROM com_vendas WHERE parceiro=$1 AND entidade=$2 AND plano IS NOT NULL AND cancelada_em IS NULL)
   SELECT d::text inicio,(d+make_interval(months=>$4))::date::text fim FROM base`,
        [pessoa, ent, dia(f, "inicio"), oferta.meses],
      )
    ).rows[0];
    inicio = periodo.inicio;
    fim = periodo.fim;
  } else {
    oferta = (
      await c.query(
        "SELECT p.*,i.descricao nome FROM com_produtos p JOIN est_itens i ON i.id=p.item AND i.ativo JOIN est_locais l ON l.id=p.local AND l.ativo WHERE p.id=$1 AND p.entidade=$2",
        [ref, ent],
      )
    ).rows[0];
    if (!oferta) throw new ErroRotina("Produto inválido.");
    const saldo = await disponivelTravado(c, oferta.item, oferta.local);
    if (saldo.disponivel < quantidade)
      throw new ErroRotina("Saldo insuficiente no local da loja.");
    movimento = (
      await inserirMovimento(c, u, {
        item_id: oferta.item,
        local_id: oferta.local,
        tipo: "saida",
        quantidade,
        data_movimento: hoje,
        origem_tipo: "loja",
        origem_id: venda,
        chave_envio: randomUUID(),
      })
    ).id;
  }
  const total = cortesia
    ? 0
    : (Math.round(Number(oferta.preco) * 100) * quantidade) / 100;
  const fonte = texto(f, "fonte"),
    externa = campo(f, "referencia") || null;
  if (fonte !== "Portal CRAC" && !externa)
    throw new ErroRotina("Informe a referência da venda no sistema de origem.");
  let titulo: string | null = null;
  if (total) {
    titulo = (
      await inserirTitulo(
        c,
        u,
        NovoTitulo.parse({
          tipo: "receber",
          entidade_id: ent,
          parceiro_id: pessoa,
          natureza_id: id(f, "natureza"),
          centro_custo_id: id(f, "centro"),
          descricao: [tipo, oferta.evento, oferta.nome]
            .filter(Boolean)
            .join(" · "),
          competencia: hoje,
          valor_total: total,
          parcelas: [{ vencimento: dia(f, "vencimento"), valor: total }],
          origem_tipo: tipo,
          origem_id: venda,
          origem_descricao: fonte,
          chave_envio: randomUUID(),
        }),
      )
    ).id;
  }
  await c.query(
    `INSERT INTO com_vendas(id,entidade,parceiro,plano,setor,produto,quantidade,total,cortesia,inicio,fim,fonte,referencia,titulo,movimento,criado_por)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)`,
    [
      venda,
      ent,
      pessoa,
      tipo === "socio" ? ref : null,
      tipo === "bilheteria" ? ref : null,
      tipo === "loja" ? ref : null,
      quantidade,
      total,
      cortesia,
      inicio,
      fim,
      fonte,
      externa,
      titulo,
      movimento,
      u.id,
    ],
  );
  await auditar(c, u, tipo + ".venda", venda);
}
export async function gravarVenda(u: Usuario, op: string, f: FormData) {
  autorizar(u, "com.vendas", "incluir");
  const ent = id(f, "entidade");
  if (!(await idsEntidades(u)).includes(ent))
    throw new ErroRotina("Entidade fora do acesso.");
  await transaction(async (c) => {
    if (op === "cancelar") return cancelar(c, u, f, ent);
    if (op === "vender") return vender(c, u, f, ent);
    let r;
    switch (op) {
      case "plano":
        r = await c.query(
          "INSERT INTO com_planos(entidade,nome,meses,preco) VALUES($1,$2,$3,$4) RETURNING id",
          [ent, texto(f, "nome"), inteiro(f, "meses", 1, 120), preco(f)],
        );
        break;
      case "evento":
        r = await c.query(
          "INSERT INTO com_eventos(entidade,nome,dia) VALUES($1,$2,$3) RETURNING id",
          [ent, texto(f, "nome"), dia(f, "dia")],
        );
        break;
      case "setor":
        r = await c.query(
          "INSERT INTO com_setores(evento,nome,capacidade,preco) SELECT id,$3,$4,$5 FROM com_eventos WHERE id=$1 AND entidade=$2 RETURNING id",
          [
            id(f, "evento"),
            ent,
            texto(f, "nome"),
            inteiro(f, "capacidade"),
            preco(f),
          ],
        );
        break;
      case "produto":
        r = await c.query(
          "INSERT INTO com_produtos(entidade,item,local,preco,licenciado) SELECT $1,id,$3,$4,$5 FROM est_itens WHERE id=$2 AND ativo AND NOT controla_lote AND NOT controla_validade AND EXISTS(SELECT 1 FROM est_locais WHERE id=$3 AND ativo AND (entidade_id=$1 OR entidade_id IS NULL)) RETURNING id",
          [
            ent,
            id(f, "item"),
            id(f, "local"),
            preco(f),
            campo(f, "licenciado") === "on",
          ],
        );
        break;
      default:
        throw new ErroRotina("Operação inválida.");
    }
    if (!r.rowCount)
      throw new ErroRotina("Cadastro indisponível para esta operação.");
    await auditar(c, u, "comercial." + op, r.rows[0].id);
  });
}
