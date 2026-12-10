import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead } from "@/components/ui";
import { BemForm } from "@/components/patrimonio-forms";
import { permite } from "@/lib/permissoes";
import { exigirArea } from "@/server/auth";
import { locaisPatrimonio, opcoesImovel } from "@/server/patrimonio/imoveis";

export const metadata = { title: "Cadastrar bem" };
export default async function NovoBem() {
  const u = await exigirArea("patrimonio", "editar");
  if (!permite(u.perfil, "pat.patrimonio", "cadastrar")) notFound();
  const [op, locais] = await Promise.all([opcoesImovel(u), locaisPatrimonio(u)]);
  return (
    <>
      <PageHead titulo="Cadastrar bem" kicker="Patrimônio > Bens"><Link className="btn btn-ghost" href="/patrimonio/bens">Voltar</Link></PageHead>
      <BemForm inicial={null} chave={randomUUID()} opcoes={{ entidades: op.entidades, locais, usuarios: op.usuarios }} />
    </>
  );
}
