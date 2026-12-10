import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead } from "@/components/ui";
import { RecebimentoForm } from "@/components/recebimento-form";
import { hojeBR } from "@/lib/periodo";
import { permite } from "@/lib/permissoes";
import { exigirArea } from "@/server/auth";
import { obterPedido, naturezaPadrao } from "@/server/compras/pedidos";
import { documentosDoPedido, itensDoPedidoParaReceber, naturezasDespesa } from "@/server/compras/recebimentos";
import { listarLocais, opcoesMovimento } from "@/server/estoque";

export const metadata = { title: "Receber pedido" };

/** Recebimento (material, almoxarifado) ou aceite (serviço, Compras) direto no pedido. */
export default async function Receber({ params }: { params: Promise<{ id: string }> }) {
  const u = await exigirArea("compras");
  const p = await obterPedido(u, (await params).id);
  if (!p || (p.status !== "aprovado" && p.status !== "enviado")) notFound();
  const pode = p.natureza === "servico" ? permite(u.perfil, "cmp.pedidos", "receber") : permite(u.perfil, "est.estoque", "receber");
  if (!pode) notFound();
  const [itens, documentos, locais, opcoes, naturezas, natureza] = await Promise.all([
    itensDoPedidoParaReceber(p.id), documentosDoPedido(p.id), listarLocais(), opcoesMovimento(), naturezasDespesa(), naturezaPadrao(),
  ]);
  return (
    <>
      <PageHead titulo={p.natureza === "servico" ? `Aceite do serviço · ${p.numero}` : `Receber ${p.numero}`} kicker={`${p.fornecedor} · ${p.natureza === "servico" ? "serviço" : "material"}`}>
        <Link className="btn btn-ghost" href={`/compras/pedidos/${p.id}`}>Voltar ao pedido</Link>
      </PageHead>
      <RecebimentoForm
        pedido={{ id: p.id, numero: p.numero, natureza: p.natureza, condicao_pagamento: p.condicao_pagamento }} itens={itens} documentos={documentos} locais={locais}
        catalogo={opcoes.itens} naturezas={naturezas} natureza={natureza} chave={randomUUID()} hoje={hojeBR().iso} valorPedido={p.total}
      />
    </>
  );
}
