import { notFound } from "next/navigation";
import { PageHead } from "@/components/ui";
import { ParceiroForm } from "@/components/parceiro-form";
import { permite } from "@/lib/permissoes";
import { exigirLogin } from "@/server/auth";

export const metadata = { title: "Novo parceiro" };
export default async function NovoParceiro({ searchParams }: { searchParams: Promise<{ voltar?: string; papel?: string }> }) {
  const u = await exigirLogin();
  if (!permite(u.perfil, "cad.parceiros", "incluir")) notFound();
  const sp=await searchParams;
  const fornecedor=sp.papel==="fornecedor";
  const voltar=sp.voltar ?? (fornecedor?"/financeiro/parceiros?papel=fornecedor":"");
  return (
    <>
      <PageHead titulo={fornecedor?"Novo fornecedor":"Novo parceiro"} kicker="Pessoa ou empresa que se relaciona com o clube" />
      <ParceiroForm p={null} voltar={voltar.startsWith("/financeiro/") ? voltar : "/financeiro/parceiros"} />
    </>
  );
}
