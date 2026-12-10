import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead } from "@/components/ui";
import { FichaForm } from "@/components/nutricao-forms";
import { permite } from "@/lib/permissoes";
import { exigirArea } from "@/server/auth";
import { itensDoCatalogo, obterFicha } from "@/server/nutricao/cardapios";

export const metadata = { title: "Ficha de preparo" };
export default async function Ficha({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string }> }) {
  const u = await exigirArea("nutricao", "editar");
  if (!permite(u.perfil, "nut.nutricao", "cardapio")) notFound();
  const f = await obterFicha(u, (await params).id);
  if (!f) notFound();
  return (
    <>
      <PageHead titulo={f.nome} kicker="Ficha de preparo"><Link className="btn btn-ghost" href="/nutricao/fichas">Voltar</Link></PageHead>
      {(await searchParams).ok && <p className="alert alert-success" role="status" style={{ marginBottom: 14 }}>Ficha salva.</p>}
      <FichaForm inicial={f} itens={await itensDoCatalogo()} />
    </>
  );
}
