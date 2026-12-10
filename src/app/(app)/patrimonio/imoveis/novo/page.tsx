import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead } from "@/components/ui";
import { ImovelForm } from "@/components/patrimonio-forms";
import { permite } from "@/lib/permissoes";
import { exigirArea } from "@/server/auth";
import { opcoesImovel } from "@/server/patrimonio/imoveis";

export const metadata = { title: "Cadastrar imóvel" };
export default async function NovoImovel({ searchParams }: { searchParams: Promise<{ pai?: string }> }) {
  const u = await exigirArea("patrimonio", "editar");
  if (!permite(u.perfil, "pat.patrimonio", "cadastrar")) notFound();
  const op = await opcoesImovel(u);
  const sp = await searchParams;
  const pai = sp.pai && op.imoveis.some((i) => i.id === sp.pai) ? sp.pai : null;
  return (
    <>
      <PageHead titulo={pai ? "Cadastrar espaço" : "Cadastrar imóvel"} kicker="CRAC Propriedades"><Link className="btn btn-ghost" href="/patrimonio/imoveis">Voltar</Link></PageHead>
      {op.entidades.length === 0 ? <p className="alert alert-error">Seu usuário não está vinculado a nenhuma entidade.</p> : <ImovelForm inicial={null} chave={randomUUID()} opcoes={op} pai={pai} />}
    </>
  );
}
