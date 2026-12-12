import { podeLegado } from "@/server/finance/escopo-legado";
import { redirect as redirecionarLegado } from "next/navigation";
import { notFound } from "next/navigation";
import { LancamentoForm } from "@/components/lancamento-form";
import { PageHead } from "@/components/ui";
import { ConfirmButton } from "@/components/confirm-button";
import { exigirUsuario } from "@/server/auth";
import { excluirLancamentoAction } from "@/server/actions/lancamentos";
import { buscar, opcoes } from "@/server/finance/lancamentos";

export const metadata = { title: "Editar lançamento" };

export default async function Editar({ params }: { params: Promise<{ id: string }> }) {
  if(!await podeLegado(await exigirUsuario("editar")))redirecionarLegado("/financeiro/executivo");
  const l = await buscar((await params).id);
  if (!l) notFound();
  return (
    <>
      <PageHead titulo="Editar lançamento" kicker={l.descricao}>
        <form action={excluirLancamentoAction}>
          <input type="hidden" name="id" value={l.id} />
          <ConfirmButton className="btn btn-danger" mensagem="Excluir este lançamento? Não dá para desfazer.">Excluir</ConfirmButton>
        </form>
      </PageHead>
      <LancamentoForm inicial={l} opcoes={await opcoes()} voltar="/lancamentos" />
    </>
  );
}
