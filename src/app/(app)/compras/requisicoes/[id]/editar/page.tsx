import { randomUUID } from "node:crypto";
import { notFound } from "next/navigation";
import { PageHead } from "@/components/ui";
import { RequisicaoForm } from "@/components/requisicao-form";
import { hojeBR } from "@/lib/periodo";
import { exigirArea } from "@/server/auth";
import { obterRequisicao } from "@/server/compras/requisicoes";
import { opcoesRequisicao } from "@/server/compras/opcoes";

export const metadata = { title: "Ajustar requisição" };
export default async function Editar({ params }: { params: Promise<{ id: string }> }) {
  const u = await exigirArea("compras");
  const r = await obterRequisicao(u, (await params).id);
  if (!r || !r.pode.editar) notFound();
  const opcoes = await opcoesRequisicao(u);
  return (
    <>
      <PageHead titulo={`Ajustar ${r.numero}`} kicker={r.status === "devolvida" ? "Devolvida para ajustes" : "Rascunho"} />
      <RequisicaoForm chave={randomUUID()} hoje={hojeBR().iso} opcoes={opcoes} inicial={r} />
    </>
  );
}
