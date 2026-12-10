import { temporadaAtual } from "@/server/configuracao";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead } from "@/components/ui";
import { OportunidadeForm } from "@/components/oportunidade-forms";
import { permite } from "@/lib/permissoes";
import { exigirArea } from "@/server/auth";
import { opcoesOportunidade } from "@/server/comercial/crm";

export const metadata = { title: "Nova oportunidade" };

export default async function Nova() {
  const u = await exigirArea("comercial");
  if (!permite(u.perfil, "com.crm", "incluir")) notFound();
  const op = await opcoesOportunidade();
  return (
    <>
      <PageHead titulo="Nova oportunidade" kicker="Patrocinador do cadastro de parceiros"><Link className="btn btn-ghost" href="/comercial/funil">Voltar</Link></PageHead>
      <div className="card"><OportunidadeForm o={null} parceiros={op.parceiros} usuarios={op.usuarios} temporada={await temporadaAtual()} /></div>
    </>
  );
}
