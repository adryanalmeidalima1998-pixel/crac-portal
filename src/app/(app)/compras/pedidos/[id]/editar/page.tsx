import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead } from "@/components/ui";
import { PedidoForm } from "@/components/pedido-form";
import { exigirArea } from "@/server/auth";
import { itensParaPedido, obterPedido, opcoesPedido } from "@/server/compras/pedidos";

export const metadata = { title: "Ajustar pedido de compra" };

export default async function EditarPedido({ params }: { params: Promise<{ id: string }> }) {
  const u = await exigirArea("compras");
  const p = await obterPedido(u, (await params).id);
  if (!p || !p.pode.editar) notFound();
  const [opcoes, abertos] = await Promise.all([opcoesPedido(u), itensParaPedido(u, p.itens.map((i) => i.requisicao_item_id).filter(Boolean) as string[])]);
  // Saldo disponível para este pedido = saldo em aberto + o que este próprio pedido já reservou.
  const saldo = new Map(abertos.map((a) => [a.id, a.saldo]));
  return (
    <>
      <PageHead titulo={`Ajustar ${p.numero}`} kicker={STATUS_TXT[p.status] ?? ""}><Link className="btn btn-ghost" href={`/compras/pedidos/${p.id}`}>Voltar</Link></PageHead>
      <PedidoForm chave={randomUUID()} opcoes={opcoes} inicial={{
        id: p.id, natureza: p.natureza, entidade_id: p.entidade_id, fornecedor_id: p.fornecedor_id, prazo_entrega: p.prazo_entrega, condicao_pagamento: p.condicao_pagamento, observacao: p.observacao,
        frete: p.frete, desconto_geral: p.desconto_geral, justificativa_direto: p.justificativa_direto, cotacao_justificativa: p.cotacao_justificativa, cotacoes: p.cotacoes,
        itens: p.itens.map((i) => ({
          requisicao_item_id: i.requisicao_item_id, origem: i.requisicao ? `${i.requisicao} item ${i.requisicao_ordem}` : null,
          saldo: i.requisicao_item_id ? Math.round(((saldo.get(i.requisicao_item_id) ?? 0) + i.quantidade) * 1000) / 1000 : null,
          item_id: i.item_id, descricao: i.descricao, unidade: i.unidade, quantidade: i.quantidade, valor_unitario: i.valor_unitario, desconto: i.desconto,
          rateio: i.rateio.map((r) => ({ centro_custo_id: r.centro_custo_id, percentual: r.percentual })),
        })),
      }} />
    </>
  );
}
const STATUS_TXT: Record<string, string> = { rascunho: "Rascunho", devolvido: "Devolvido para ajustes" };
