import {redirect} from "next/navigation"
import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead } from "@/components/ui";
import { PedidoForm, type InicialPedido } from "@/components/pedido-form";
import { permite } from "@/lib/permissoes";
import { exigirArea } from "@/server/auth";
import { itensParaPedido, opcoesPedido } from "@/server/compras/pedidos";

export const metadata = { title: "Novo pedido de compra" };

/** Pedido direto (sem parâmetros) ou gerado a partir de itens de requisições aprovadas (?item=...&item=... ou ?requisicao=...). */
export default async function NovoPedido({ searchParams }: { searchParams: Promise<{ item?: string | string[]; requisicao?: string }> }) {
  const u = await exigirArea("compras");
  if (!permite(u.perfil, "cmp.pedidos", "incluir")) notFound();
  const sp = await searchParams;
  const ids = ([] as string[]).concat(sp.item ?? []).flatMap((x) => x.split(",")).filter((x) => /^[0-9a-f-]{36}$/i.test(x));
  const opcoes = await opcoesPedido(u);
  let itens: Awaited<ReturnType<typeof itensParaPedido>> = [];
  if (ids.length) itens = await itensParaPedido(u, ids);
  else if (sp.requisicao && /^[0-9a-f-]{36}$/i.test(sp.requisicao)) itens = (await itensParaPedido(u, null)).filter((i) => i.requisicao_id === sp.requisicao);
  const deRequisicao = ids.length > 0 || !!sp.requisicao;
  if(!deRequisicao)redirect("/compras/necessidades")
  const entidades = [...new Set(itens.map((i) => i.entidade_id))];

  if (deRequisicao && (!itens.length || entidades.length > 1)) {
    return (
      <>
        <PageHead titulo="Novo pedido de compra" kicker="A partir de requisição aprovada" />
        <p className="alert alert-error">{itens.length ? "Os itens escolhidos são de entidades diferentes: faça um pedido para cada entidade." : "Esses itens não têm mais saldo a pedir (ou a requisição não está aprovada)."}</p>
        <Link className="btn btn-ghost" href="/compras/necessidades">Voltar às necessidades</Link>
      </>
    );
  }
  const inicial: InicialPedido = {
    id: null, entidade_id: entidades[0] ?? opcoes.entidades[0]?.id ?? "", fornecedor_id: "", prazo_entrega: null, condicao_pagamento: "", observacao: null,
    frete: 0, desconto_geral: 0, justificativa_direto: null, cotacao_justificativa: null, cotacoes: [],
    itens: itens.map((i) => ({
      requisicao_item_id: i.id, origem: `${i.numero} item ${i.ordem}`, saldo: i.saldo, item_id: i.item_id, descricao: `${i.codigo ? i.codigo + " · " : ""}${i.descricao}`,
      unidade: i.unidade, quantidade: i.saldo, valor_unitario: i.valor_unitario_estimado, desconto: 0, rateio: [{ centro_custo_id: i.centro_custo_id, percentual: 100 }],
    })),
  };
  return (
    <>
      <PageHead titulo="Novo pedido de compra" kicker={deRequisicao ? `A partir de ${[...new Set(itens.map((i) => i.numero))].join(", ")}` : "Pedido direto, sem requisição"}>
        <Link className="btn btn-ghost" href="/compras/pedidos">Voltar</Link>
      </PageHead>
      <PedidoForm chave={randomUUID()} inicial={inicial} opcoes={opcoes} />
    </>
  );
}
