import { randomUUID } from "node:crypto";
import { notFound } from "next/navigation";
import { PageHead } from "@/components/ui";
import { TransferenciaForm } from "@/components/nutricao-forms";
import { hojeBR } from "@/lib/periodo";
import { permite } from "@/lib/permissoes";
import { exigirArea } from "@/server/auth";
import { listarLocais } from "@/server/estoque";
import { itensDoCatalogo } from "@/server/nutricao/cardapios";

export const metadata = { title: "Transferência entre locais" };
export default async function Transferencia() {
  const u = await exigirArea("estoque", "editar");
  if (!permite(u.perfil, "est.estoque", "movimentar")) notFound();
  return (
    <>
      <PageHead titulo="Transferência entre locais" kicker="Saída e entrada vinculadas, na mesma operação" />
      <TransferenciaForm itens={await itensDoCatalogo()} locais={await listarLocais()} hoje={hojeBR().iso} chave={randomUUID()} />
    </>
  );
}
