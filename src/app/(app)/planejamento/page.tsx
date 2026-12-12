import { podeLegado } from "@/server/finance/escopo-legado";
import { redirect as redirecionarLegado } from "next/navigation";
import { SeletorTemporada } from "@/components/temporada-financeira";
import { temporadaFinanceira } from "@/server/finance/temporadas";
import Link from "next/link";
import { Simulador } from "@/components/simulador";
import { PageHead, Vazio } from "@/components/ui";
import { exigirUsuario, podeEditar } from "@/server/auth";
import { plano } from "@/server/folha/consultas";

export const metadata = { title: "Planejamento da temporada" };

export default async function Planejamento({ searchParams }: { searchParams: Promise<{ temporada?: string }> }) {
  const u = await exigirUsuario();
  if(!await podeLegado(u))redirecionarLegado("/financeiro/executivo");
  const temporada = await temporadaFinanceira(await searchParams);
  const { itens, bicho } = await plano(temporada.ano);
  return (
    <>
      <PageHead titulo="Planejamento da temporada" kicker="Estudo de custo de pessoal e premiação por jogo">
        {itens.length > 0 && <a className="btn" href={`/api/pdf/planejamento?temporada=${temporada.ano}`} target="_blank" rel="noopener">PDF do planejamento</a>}
      </PageHead>
      <SeletorTemporada base="/planejamento" temporada={temporada} />
      {itens.length ? <Simulador key={temporada.ano} itensIniciais={itens} bicho={bicho} /> : (
        <Vazio titulo="Estudo de custos a definir">{podeEditar(u) && <Link className="btn" href={`/importar?temporada=${temporada.ano}`}>Importar estudo quando estiver pronto</Link>}</Vazio>
      )}
    </>
  );
}
