import Link from "next/link";
import { Simulador } from "@/components/simulador";
import { PageHead, Vazio } from "@/components/ui";
import { exigirUsuario, podeEditar } from "@/server/auth";
import { plano } from "@/server/folha/consultas";

export const metadata = { title: "Planejamento da temporada" };

export default async function Planejamento() {
  const u = await exigirUsuario();
  const { itens, bicho } = await plano();
  return (
    <>
      <PageHead titulo="Planejamento da temporada" kicker="Estudo de custo com encargos (aba TEMPORADA)">
        {itens.length > 0 && <a className="btn" href="/api/pdf/planejamento" target="_blank" rel="noopener">PDF do planejamento</a>}
      </PageHead>
      {itens.length ? <Simulador itensIniciais={itens} bicho={bicho} /> : (
        <Vazio titulo="O estudo da temporada ainda não foi importado">{podeEditar(u) && <Link className="btn" href="/importar">Importar a planilha</Link>}</Vazio>
      )}
    </>
  );
}
