import { podeLegado } from "@/server/finance/escopo-legado";
import { redirect as redirecionarLegado } from "next/navigation";
import { temporadaFinanceira } from "@/server/finance/temporadas";
import { Importador } from "@/components/importador";
import { PageHead } from "@/components/ui";
import { exigirUsuario } from "@/server/auth";

export const metadata = { title: "Importar planilha" };

export default async function ImportarPage({ searchParams }: { searchParams: Promise<{ temporada?: string }> }) {
  if(!await podeLegado(await exigirUsuario("editar")))redirecionarLegado("/financeiro/executivo");
  const sp = await searchParams;
  const { ano, anos, atual } = await temporadaFinanceira(sp);
  return (
    <>
      <PageHead titulo="Importar planilha" kicker="Leve as planilhas do financeiro para o portal" />
      <Importador anoInicial={sp.temporada ? ano : undefined} anos={Array.from(new Set([atual + 1, atual - 1, ...anos])).sort((a, b) => b - a)} />
      <p className="small muted" style={{ marginTop: 14 }}>
        Nada é gravado antes da conferência. Cada importação fica no histórico e pode ser desfeita inteira, sem afetar o resto.
        Categorias, centros de custo e contas que ainda não existem são criados pelo nome que vier na planilha.
      </p>
    </>
  );
}
