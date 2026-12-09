import { redirect } from "next/navigation";
import { LinhaForm } from "@/components/folha-forms";
import { PageHead } from "@/components/ui";
import { GRUPOS } from "@/lib/folha/planilha";
import { mesLongo } from "@/lib/format";
import { exigirUsuario } from "@/server/auth";
import { resumoMeses } from "@/server/folha/consultas";

export const metadata = { title: "Nova linha da folha" };

export default async function NovaLinha({ searchParams }: { searchParams: Promise<{ mes?: string; grupo?: string }> }) {
  await exigirUsuario("editar");
  const sp = await searchParams;
  const mes = (await resumoMeses()).find((m) => m.competencia === sp.mes);
  if (!mes || mes.fechado) redirect("/folha");
  const grupo = GRUPOS.find((g) => g === sp.grupo) ?? "Elenco";
  return (
    <>
      <PageHead titulo="Nova linha" kicker={`Folha de ${mesLongo(mes.competencia)}`} />
      <LinhaForm competencia={mes.competencia} inicial={{ grupo }} />
    </>
  );
}
