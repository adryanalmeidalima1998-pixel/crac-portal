import { notFound } from "next/navigation";
import { PageHead } from "@/components/ui";
import { ParametrosNutricaoForm } from "@/components/nutricao-forms";
import { permite } from "@/lib/permissoes";
import { exigirArea } from "@/server/auth";
import { query } from "@/server/db";
import { parametros } from "@/server/nutricao/comum";

export const metadata = { title: "Nutrição: locais e centro de custo" };
export default async function Configuracao({ searchParams }: { searchParams: Promise<{ ok?: string }> }) {
  const u = await exigirArea("nutricao");
  if (!permite(u.perfil, "nut.nutricao", "configurar")) notFound();
  const [p, locais, centros] = await Promise.all([parametros(), query<{ id: string; nome: string }>("SELECT id, nome FROM est_locais WHERE ativo ORDER BY nome"),
    query<{ id: string; nome: string }>("SELECT id, nome FROM centros_custo WHERE ativo ORDER BY nome")]);
  return (
    <>
      <PageHead titulo="Locais e centro de custo" kicker="Nutrição, cozinha e suplementação" />
      {(await searchParams).ok && <p className="alert alert-success" role="status" style={{ marginBottom: 14 }}>Configuração salva.</p>}
      {!p.centro_custo_id && <p className="alert alert-info" style={{ marginBottom: 14 }}>Falta o centro de custo da alimentação: sem ele a cozinha não confirma preparo nem pede insumos. Cadastre-o em Configurações &gt; Centros de custo, se ainda não existir.</p>}
      <div className="card" style={{ maxWidth: 900 }}><ParametrosNutricaoForm p={p} locais={locais} centros={centros} /></div>
    </>
  );
}
