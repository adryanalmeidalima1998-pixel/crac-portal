import { podeLegado } from "@/server/finance/escopo-legado";
import { redirect as redirecionarLegado } from "next/navigation";
import { redirect } from "next/navigation";
import { atletasParaFolha } from "@/server/folha/atletas";
import { LinhaForm } from "@/components/folha-forms";
import { PageHead } from "@/components/ui";
import { GRUPOS } from "@/lib/folha/planilha";
import { mesLongo } from "@/lib/format";
import { exigirUsuario } from "@/server/auth";
import { resumoMeses } from "@/server/folha/consultas";

export const metadata = { title: "Nova linha da folha" };

export default async function NovaLinha({ searchParams }: { searchParams: Promise<{ mes?: string; grupo?: string; atleta?:string }> }) {
  const u=await exigirUsuario("editar");
  if(!await podeLegado(u))redirecionarLegado("/financeiro/executivo");
  const sp = await searchParams;
  const mes = (await resumoMeses()).find((m) => m.competencia === sp.mes);
  if (!mes || mes.fechado) redirect("/folha");
  const grupo = GRUPOS.find((g) => g === sp.grupo) ?? "Elenco";
  return (
    <>
      <PageHead titulo="Nova linha" kicker={`Folha de ${mesLongo(mes.competencia)}`} />
      <LinhaForm atletas={await atletasParaFolha(u)} competencia={mes.competencia} inicial={{ grupo,atleta_id:/^\d+$/.test(sp.atleta??"")?Number(sp.atleta):null }} />
    </>
  );
}
