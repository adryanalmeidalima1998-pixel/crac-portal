import { notFound } from "next/navigation";
import { PageHead } from "@/components/ui";
import { ParceiroForm } from "@/components/parceiro-form";
import { AtletaLink } from "@/components/atleta-link";
import { permite } from "@/lib/permissoes";
import { exigirLogin } from "@/server/auth";
import { obterParceiro } from "@/server/cadastros";

export const metadata = { title: "Parceiro" };
export default async function Parceiro({ params }: { params: Promise<{ id: string }> }) {
  const u = await exigirLogin();
  if (!permite(u.perfil, "cad.parceiros", "ver")) notFound();
  const p = await obterParceiro(u, (await params).id);
  if (!p) notFound();
  const edita = permite(u.perfil, "cad.parceiros", "alterar");
  return (
    <>
      <PageHead titulo={p.nome} kicker={`Parceiro · ${p.titulos} título(s) financeiro(s)`}>
        {p.atleta_id && <AtletaLink id={p.atleta_id} className="btn btn-ghost">Ficha do atleta</AtletaLink>}
      </PageHead>
      {edita ? <ParceiroForm p={p} voltar="/financeiro/parceiros" /> : (
        <div className="card"><p>{p.nome_fantasia ?? ""}</p><p className="small muted">Seu perfil só consulta este cadastro.</p></div>
      )}
    </>
  );
}
