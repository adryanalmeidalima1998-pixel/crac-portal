import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead } from "@/components/ui";
import { ManutencaoForm } from "@/components/patrimonio-forms";
import { permite } from "@/lib/permissoes";
import { hojeBR } from "@/lib/periodo";
import { exigirArea } from "@/server/auth";
import { opcoesManutencao } from "@/server/patrimonio/manutencoes";

export const metadata = { title: "Abrir ordem de manutenção" };
export default async function NovaManutencao({ searchParams }: { searchParams: Promise<{ imovel?: string; bem?: string }> }) {
  const u = await exigirArea("patrimonio", "editar");
  if (!permite(u.perfil, "pat.patrimonio", "manutencao")) notFound();
  const op = await opcoesManutencao(u);
  const sp = await searchParams;
  return (
    <>
      <PageHead titulo="Abrir ordem de manutenção" kicker="Imóvel, espaço ou bem"><Link className="btn btn-ghost" href="/patrimonio/manutencoes">Voltar</Link></PageHead>
      <ManutencaoForm inicial={null} chave={randomUUID()} opcoes={op} hoje={hojeBR().iso} eu={u.id}
        padrao={{ imovel_id: op.locais.some((l) => l.id === sp.imovel) ? sp.imovel : null, bem_id: op.bens.some((b) => b.id === sp.bem) ? sp.bem : null }} />
    </>
  );
}
