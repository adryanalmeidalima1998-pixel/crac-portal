import { podeLegado } from "@/server/finance/escopo-legado";
import { redirect as redirecionarLegado } from "next/navigation";
import { SeletorTemporada } from "@/components/temporada-financeira";
import { temporadaFinanceira } from "@/server/finance/temporadas";
import { NovoMesForm } from "@/components/folha-forms";
import { PageHead } from "@/components/ui";
import { proximoMes } from "@/lib/folha/edicao";
import { exigirUsuario } from "@/server/auth";
import { resumoMeses } from "@/server/folha/consultas";

export const metadata = { title: "Abrir mês" };

export default async function NovoMes({ searchParams }: { searchParams: Promise<{ temporada?: string }> }) {
  if(!await podeLegado(await exigirUsuario("editar")))redirecionarLegado("/financeiro/executivo");
  const temporada = await temporadaFinanceira(await searchParams);
  const meses = (await resumoMeses(temporada.ano)).map((m) => m.competencia);
  const proximo = meses.length ? proximoMes(meses[meses.length - 1]) : temporada.mesPadrao;
  const sugestao = proximo.startsWith(String(temporada.ano)) ? proximo : temporada.mesPadrao;
  return (
    <>
      <PageHead titulo="Abrir mês" kicker="A folha do mês passa a ser lançada no portal" />
      <SeletorTemporada base="/folha/novo-mes" temporada={temporada} />
      <NovoMesForm key={temporada.ano} sugestao={sugestao} meses={meses} ano={temporada.ano} />
    </>
  );
}
