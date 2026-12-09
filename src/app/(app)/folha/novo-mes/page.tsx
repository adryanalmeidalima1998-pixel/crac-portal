import { NovoMesForm } from "@/components/folha-forms";
import { PageHead } from "@/components/ui";
import { proximoMes } from "@/lib/folha/edicao";
import { exigirUsuario } from "@/server/auth";
import { resumoMeses } from "@/server/folha/consultas";

export const metadata = { title: "Abrir mês" };

export default async function NovoMes() {
  await exigirUsuario("editar");
  const meses = (await resumoMeses()).map((m) => m.competencia);
  const hoje = new Date().toISOString().slice(0, 7);
  const sugestao = meses.length ? proximoMes(meses[meses.length - 1]) : hoje;
  return (
    <>
      <PageHead titulo="Abrir mês" kicker="A folha do mês passa a ser lançada no portal" />
      <NovoMesForm sugestao={sugestao} meses={meses} />
    </>
  );
}
