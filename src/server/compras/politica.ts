import { recalcularOrigem } from "./saldo-pedido";
import "server-only";
import type { PoolClient } from "pg";
import { z } from "zod";
import type { Usuario } from "../auth";
import { idsEntidades } from "../entidades";
import { hojeBR } from "@/lib/periodo";
import { brutoItem } from "@/lib/compras/pedidos";
import { textoDDL } from "@/lib/ddl";
import { ErroCompras } from "./requisicoes";
import { validar } from "../fornecedores/regras";
import { cnpjValido } from "@/lib/documentos-fiscais";
import { permite } from "@/lib/permissoes";
const negar = (m: string): never => {
  throw new ErroCompras(m);
};
const reais = z.coerce.number().nonnegative().max(999999999).multipleOf(0.01);
const id = z.uuid(),
  data = z.iso.date(),
  texto = z.string().trim().min(2).max(800);
export const Politica = z.object({
  entidade: id,
  fonte: id.nullish(),
  natureza: z.enum(["material", "servico"]),
  inicio: data,
  fim: data,
  minimo: reais,
  maximo: reais,
  propostas: z.coerce.number().int().min(2).max(3),
  dias: z.coerce.number().refine((n) => [15, 20].includes(n)),
  base: z.enum(["aceite", "apresentacao"]),
  uteis: z.boolean(),
  feriados: z.array(data).max(500),
  tesoureiro: id.nullish(),
  delegacao: texto.nullish(),
  avisar: id.nullish(),
  referencia: texto.min(5),
});
export async function aprovarPolitica(
  c: PoolClient,
  u: Usuario,
  d: z.infer<typeof Politica>,
) {
  if (
    u.perfil !== "presidencia" ||
    !(await idsEntidades(u)).includes(d.entidade)
  )
    negar("A Presidência deve aprovar esta política.");
  if (d.tesoureiro && (!d.delegacao || d.delegacao.length < 5))
    negar("Registre o ato de designação.");
  for (const user of [d.tesoureiro, d.avisar])
    if (
      user &&
      !(
        await c.query(
          "select 1 from usuario_entidades where usuario_id=$1 and entidade_id=$2",
          [user, d.entidade],
        )
      ).rowCount
    )
      negar("Usuário fora da entidade.");
  if (
    d.fonte &&
    !(
      await c.query("SELECT 1 FROM fin_fontes WHERE id=$1 AND entidade_id=$2", [
        d.fonte,
        d.entidade,
      ])
    ).rowCount
  )
    negar("Fonte de outra entidade.");
  await c.query(
    `INSERT INTO cmp_politicas(entidade_id,fonte_id,natureza,inicio,fim,minimo,maximo,propostas,dias,base,uteis,feriados,tesoureiro,delegacao,avisar,referencia,presidente)
VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)`,
    [
      d.entidade,
      d.fonte,
      d.natureza,
      d.inicio,
      d.fim,
      d.minimo,
      d.maximo,
      d.propostas,
      d.dias,
      d.base,
      d.uteis,
      d.feriados,
      d.tesoureiro,
      d.delegacao,
      d.avisar,
      d.referencia,
      u.id,
    ],
  );
}
export async function politicaPedido(c: PoolClient, p: Record<string, any>) {
  const fontes: string[] = (
    await c.query(
      "SELECT DISTINCT fonte_id FROM fin_fonte_rateios WHERE pedido_id=$1",
      [p.id],
    )
  ).rows.map((x) => x.fonte_id);
  const regras = [];
  for (const fonte of fontes.length ? fontes : [null]) {
    const r = (
      await c.query(
        `SELECT * FROM cmp_politicas WHERE entidade_id=$1 AND natureza=$2 AND fonte_id IS NOT DISTINCT FROM $3::uuid AND $4 BETWEEN minimo AND maximo AND $5::date BETWEEN inicio AND fim ORDER BY criado_em DESC,id LIMIT 1`,
        [p.entidade_id, p.natureza, fonte, p.total, hojeBR().iso],
      )
    ).rows[0];
    if (!r)
      negar(
        "Sem política aprovada para a entidade, tipo, fonte, data e valor. Consulte a Presidência.",
      );
    regras.push(r);
  }
  const d = regras[0];
  if (
    regras.some(
      (x) =>
        textoDDL(x as any) !== textoDDL(d as any) ||
        JSON.stringify(x.feriados) !== JSON.stringify(d.feriados),
    )
  )
    negar("As fontes têm prazos incompatíveis.");
  return {
    ...d,
    ids: regras.map((x) => x.id).sort(),
    fontes,
    propostas: Math.max(...regras.map((x) => x.propostas)),
    tesoureiro: regras.every((x) => x.tesoureiro === d.tesoureiro)
      ? d.tesoureiro
      : null,
    condicao: textoDDL(d as any),
  };
}
export const Proposta = z.object({
  canal: z.enum(["pdf", "email", "foto", "link", "online"]),
  link: z
    .url({ protocol: /^https$/ })
    .max(900)
    .nullish(),
  data,
  frete: reais,
  desconto: reais,
  tributos: texto,
  disponibilidade: texto,
  evidencia: id,
  comunicacao: texto.min(5),
  itens: z
    .array(
      z.object({
        equivalente: texto,
        quantidade: z.coerce.number().positive().max(9999999).multipleOf(0.001),
        preco: z.coerce.number().min(0).max(99999999).multipleOf(0.0001),
      }),
    )
    .min(1),
});
export async function registrarProposta(
  c: PoolClient,
  u: Usuario,
  qid: string,
  d: z.infer<typeof Proposta>,
) {
  const q = (
    await c.query(
      `SELECT p.*,q.valor_total,q.validade::text ate,q.fornecedor_id empresa,q.prazo_entrega_dias prazo,q.condicao_pagamento termos,a.documento FROM cmp_cotacoes q JOIN cmp_pedidos p ON p.id=q.pedido_id JOIN parceiros a ON a.id=q.fornecedor_id WHERE q.id=$1 FOR UPDATE OF p,q`,
      [qid],
    )
  ).rows[0];
  if (
    !q ||
    !(await idsEntidades(u)).includes(q.entidade_id) ||
    !permite(u.perfil, "cmp.pedidos", "incluir") ||
    !["rascunho", "devolvido"].includes(q.status)
  )
    negar("Proposta indisponível para edição.");
  const r = await politicaPedido(c, q);
  if (!cnpjValido(q.documento ?? "")) negar("Regularize o CNPJ do fornecedor.");
  if (
    d.data > hojeBR().iso ||
    !q.ate ||
    q.ate < hojeBR().iso ||
    q.prazo == null ||
    !q.termos
  )
    negar("Revise data, validade, prazo e condição da proposta.");
  if (["link", "online"].includes(d.canal) && !d.link)
    negar("Informe a URL da consulta.");
  const ev = (
    await c.query(
      "SELECT hash FROM fin_dossie WHERE pedido_id=$1 AND id=$2 AND finalidade=$3",
      [q.id, d.evidencia, "cotacao:" + qid],
    )
  ).rows[0];
  if (!ev) negar("Anexe a evidência desta cotação.");
  const itens = (
    await c.query(
      "SELECT quantidade::float qtd,valor_unitario::float preco FROM cmp_pedido_itens WHERE pedido_id=$1 ORDER BY ordem",
      [q.id],
    )
  ).rows;
  if (
    itens.length !== d.itens.length ||
    itens.some((x, i) => x.qtd !== d.itens[i].quantidade)
  )
    negar("Quantidades incompatíveis com o pedido.");
  if (
    (
      await c.query("SELECT 1 FROM cmp_cotacoes WHERE id=$1 AND escolhida", [
        qid,
      ])
    ).rowCount &&
    (itens.some((x, i) => x.preco !== d.itens[i].preco) ||
      Math.round(d.frete * 100) !== Math.round(q.frete * 100) ||
      Math.round(d.desconto * 100) !==
        Math.round((Number(q.desconto_itens) + Number(q.desconto_geral)) * 100))
  )
    negar("Preços, frete ou descontos da escolha divergem do pedido.");
  const total =
    d.itens.reduce((s, i) => s + brutoItem(i.quantidade, i.preco), 0) +
    Math.round(d.frete * 100) -
    Math.round(d.desconto * 100);
  if (total !== Math.round(q.valor_total * 100))
    negar("Itens, frete e desconto não fecham o total cotado.");
  await validar(
    c,
    q.entidade_id,
    q.empresa,
    q.natureza,
    r.fontes,
    "cotacao",
    d.data,
  );
  await c.query("UPDATE cmp_cotacoes SET proposta=$2 WHERE id=$1", [
    qid,
    {
      ...d,
      hash: ev.hash,
      autor: u.id,
      politicas: r.ids,
      ddl: r.condicao,
      regularidade: "Verificação concluída conforme matriz aplicável",
      verificado: new Date(),
    },
  ]);
}
export async function conferirRegras(c: PoolClient, id: string, u?: Usuario) {
  const p = (
    await c.query("SELECT * FROM cmp_pedidos WHERE id=$1 FOR UPDATE", [id])
  ).rows[0];
  if (p.origem !== "requisicao")
    negar(
      "O fluxo exige requisição formal aprovada. Pedido direto desativado.",
    );
  const r = await politicaPedido(c, p);
  if (u && u.perfil !== "presidencia" && u.id !== r.tesoureiro)
    negar(
      "Somente Presidência ou tesoureiro formalmente designado com alçada.",
    );
  if (
    (
      await c.query(
        `SELECT 1 FROM cmp_pedido_itens i LEFT JOIN cmp_requisicao_itens ri ON ri.id=i.requisicao_item_id LEFT JOIN cmp_requisicoes rq ON rq.id=ri.requisicao_id WHERE i.pedido_id=$1 AND (rq.id IS NULL OR rq.status<>'aprovada' OR (rq.fonte_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM fin_fonte_rateios f WHERE f.pedido_id=$1 AND f.fonte_id=rq.fonte_id AND (rq.rubrica_id IS NULL OR rq.rubrica_id=f.rubrica_id))))`,
        [id],
      )
    ).rowCount
  )
    negar("Requisição ou rateio de origem incompatível.");
  const qs = (
    await c.query(
      "SELECT q.*,q.validade::text ate,a.documento FROM cmp_cotacoes q JOIN parceiros a ON a.id=q.fornecedor_id WHERE pedido_id=$1 ORDER BY q.id",
      [id],
    )
  ).rows;
  if (
    new Set(qs.map((q) => q.documento)).size !== qs.length ||
    new Set(qs.map((q) => q.proposta?.hash)).size !== qs.length
  )
    negar("Propostas precisam de fornecedores e evidências distintos.");
  if (
    !qs.length ||
    qs.some(
      (q) =>
        !cnpjValido(q.documento ?? "") ||
        !q.proposta ||
        q.ate < hojeBR().iso ||
        JSON.stringify(q.proposta.politicas) !== JSON.stringify(r.ids),
    )
  )
    negar(
      "Complete todas as propostas com evidências vigentes e DDL da política atual.",
    );
  if (
    u &&
    (
      await c.query(
        "SELECT 1 FROM cmp_pedido_historico WHERE pedido_id=$1 AND usuario_id=$2 AND acao IN ('editar','criar','enviar_aprovacao','reabrir')",
        [id, u.id],
      )
    ).rowCount
  )
    negar("O comprador não pode autorizar sua própria operação.");
  if (u && qs.some((q) => q.proposta.autor === u.id))
    negar("Quem registrou as propostas não pode autorizar a compra.");
  const q = qs.find((q) => q.escolhida);
  if (
    !q ||
    q.fornecedor_id !== p.fornecedor_id ||
    q.valor_total !== p.total ||
    !p.cotacao_justificativa ||
    p.cotacao_justificativa.length < 8
  )
    negar("Escolha e justifique a proposta do fornecedor pelo total exato.");
  if (
    q.condicao_pagamento !== r.condicao ||
    p.condicao_pagamento !== r.condicao
  )
    negar(
      "A proposta escolhida e o pedido devem registrar a condição exata: " +
        r.condicao,
    );
  if (qs.length < r.propostas && !p.excecao)
    negar(
      "Mínimo de " +
        r.propostas +
        " propostas. Registre uma exceção documentada para assinatura na autorização.",
    );
  if (u && p.excecao?.autor === u.id)
    negar("Solicitante da exceção não pode assiná-la.");
  if (u && JSON.stringify(p.regra?.ids) !== JSON.stringify(r.ids))
    negar("A política mudou. Devolva para nova análise.");
  await c.query("UPDATE cmp_pedidos SET regra=$2 WHERE id=$1", [id, r]);
  const itens = (
    await c.query(
      "SELECT i.*, (SELECT jsonb_agg(to_jsonb(a)) FROM cmp_pedido_rateios a WHERE a.pedido_item_id=i.id) rateio FROM cmp_pedido_itens i WHERE i.pedido_id=$1 ORDER BY i.ordem",
      [id],
    )
  ).rows;
  return {
    itens,
    fornecedor: p.fornecedor_id,
    condicao: p.condicao_pagamento,
    prazo: p.prazo_entrega,
    politica: r,
    propostas: qs,
    excecao: p.excecao,
    escolha: p.cotacao_justificativa,
    menor: Math.min(...qs.map((x) => Number(x.valor_total))),
    revisao: p.revisao,
  };
}
export async function avisar(c: PoolClient, id: string, m: string) {
  await c.query(
    `INSERT INTO cmp_avisos(pedido_id,destinatario,texto)
SELECT p.id,alvo,p.numero||' · '||$2 FROM cmp_pedidos p CROSS JOIN LATERAL (SELECT p.criado_por alvo UNION SELECT (p.regra->>'avisar')::uuid UNION SELECT rq.solicitante_id FROM cmp_pedido_itens i JOIN cmp_requisicao_itens ri ON ri.id=i.requisicao_item_id JOIN cmp_requisicoes rq ON rq.id=ri.requisicao_id WHERE i.pedido_id=p.id) lista WHERE p.id=$1 AND alvo IS NOT NULL`,
    [id, m],
  );
}
export async function ajustar(
  c: PoolClient,
  u: Usuario,
  id: string,
  acao: string,
  motivo: string,
  tipo: string,
  arquivo: string,
) {
  const p = (
    await c.query(
      "SELECT * FROM cmp_pedidos WHERE id=$1 AND entidade_id=ANY($2::uuid[]) FOR UPDATE",
      [id, await idsEntidades(u)],
    )
  ).rows[0];
  if (
    !p ||
    !permite(u.perfil, "cmp.pedidos", "incluir") ||
    motivo.trim().length < 8
  )
    negar("Revise o acesso e informe uma justificativa detalhada.");
  if (acao === "excecao") {
    if (
      !["rascunho", "devolvido"].includes(p.status) ||
      !["exclusivo", "urgencia", "tecnica"].includes(tipo) ||
      !(
        await c.query(
          "SELECT 1 FROM fin_dossie WHERE id=$1 AND pedido_id=$2 AND finalidade='excecao'",
          [arquivo, id],
        )
      ).rowCount
    )
      negar("Exceção exige evidência escrita desta minuta.");
    await c.query("UPDATE cmp_pedidos SET excecao=$2 WHERE id=$1", [
      id,
      { tipo, motivo, arquivo, autor: u.id },
    ]);
  } else if (acao === "ciencia") {
    if (!p.regra || p.status !== "enviado" || p.ciencia)
      negar("A ciência requer pedido autorizado e enviado.");
    await c.query(
      "UPDATE cmp_pedidos SET ciencia=$2,ciencia_em=now() WHERE id=$1",
      [id, motivo],
    );
  } else if (acao === "reabrir") {
    if (
      !["aguardando_aprovacao", "aprovado", "enviado"].includes(p.status) ||
      p.status_recebimento !== "pendente" ||
      (
        await c.query("SELECT 1 FROM fin_adiantamentos WHERE pedido_id=$1", [
          id,
        ])
      ).rowCount
    )
      negar("Não reabra um pedido já recebido ou antecipado.");
    await c.query(
      "UPDATE cmp_pedidos SET status='devolvido',regra=NULL,excecao=NULL,ciencia=NULL,ciencia_em=NULL,aprovador_id=NULL,decidido_em=NULL,revisao=revisao+1,numero=$2 WHERE id=$1",
      [id, "MIN-" + id.slice(0, 12) + "-" + (p.revisao + 1)],
    );
    await c.query("UPDATE cmp_cotacoes SET proposta=NULL WHERE pedido_id=$1", [
      id,
    ]);
    await recalcularOrigem(
      c,
      u,
      (
        await c.query(
          "SELECT requisicao_item_id FROM cmp_pedido_itens WHERE pedido_id=$1",
          [id],
        )
      ).rows.map((x) => x.requisicao_item_id),
    );
    await avisar(c, id, "Decisão reaberta · aprovação anterior sem efeito");
  } else negar("Ação inválida.");
  await c.query(
    "INSERT INTO cmp_pedido_historico(pedido_id,acao,de_status,para_status,motivo,usuario_id,detalhes) VALUES($1,$2,$3,$4,$5,$6,$7)",
    [
      id,
      acao,
      p.status,
      acao === "reabrir" ? "devolvido" : p.status,
      motivo,
      u.id,
      { numero: p.numero, versao: p.revisao, tipo, arquivo },
    ],
  );
}
