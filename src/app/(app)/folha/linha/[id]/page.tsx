import { podeLegado } from "@/server/finance/escopo-legado";
import { redirect as redirecionarLegado } from "next/navigation";
import { notFound, redirect } from "next/navigation";
import { ConfirmButton } from "@/components/confirm-button";
import { atletasParaFolha } from "@/server/folha/atletas";
import { LinhaForm } from "@/components/folha-forms";
import { PageHead } from "@/components/ui";
import { mesLongo } from "@/lib/format";
import { exigirUsuario } from "@/server/auth";
import { excluirLinhaAction } from "@/server/actions/folha";
import { buscarLinha } from "@/server/folha/consultas";

export const metadata = { title: "Editar linha da folha" };

export default async function EditarLinha({ params }: { params: Promise<{ id: string }> }) {
  const u=await exigirUsuario("editar");
  if(!await podeLegado(u))redirecionarLegado("/financeiro/executivo");
  const l = await buscarLinha((await params).id);
  if (!l) notFound();
  if (l.fechado) redirect(`/folha?mes=${l.competencia}`);
  return (
    <>
      <PageHead titulo="Editar linha" kicker={`Folha de ${mesLongo(l.competencia)} · ${l.grupo}`}>
        <form action={excluirLinhaAction}>
          <input type="hidden" name="id" value={l.id} />
          <ConfirmButton mensagem="Excluir esta linha da folha?">Excluir linha</ConfirmButton>
        </form>
      </PageHead>
      <LinhaForm atletas={await atletasParaFolha(u)} competencia={l.competencia} inicial={l} />
    </>
  );
}
