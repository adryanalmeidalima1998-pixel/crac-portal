import { podeLegado } from "@/server/finance/escopo-legado";
import { redirect as redirecionarLegado } from "next/navigation";
import { LancamentoForm } from "@/components/lancamento-form";
import { PageHead } from "@/components/ui";
import { exigirUsuario } from "@/server/auth";
import { opcoes } from "@/server/finance/lancamentos";

export const metadata = { title: "Novo lançamento" };

export default async function Novo({ searchParams }: { searchParams: Promise<{ tipo?: string; voltar?: string }> }) {
  if(!await podeLegado(await exigirUsuario("editar")))redirecionarLegado("/financeiro/executivo");
  const sp = await searchParams;
  const voltar = sp.voltar?.startsWith("/") && !sp.voltar.startsWith("//") ? sp.voltar : "/lancamentos";
  return (
    <>
      <PageHead titulo="Novo lançamento" kicker="Receita ou despesa avulsa" />
      <LancamentoForm inicial={sp.tipo === "receita" ? { tipo: "receita" } : null} opcoes={await opcoes()} voltar={voltar} />
    </>
  );
}
