import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead } from "@/components/ui";
import { FichaForm } from "@/components/nutricao-forms";
import { permite } from "@/lib/permissoes";
import { exigirArea } from "@/server/auth";
import { itensDoCatalogo } from "@/server/nutricao/cardapios";

export const metadata = { title: "Nova ficha de preparo" };
export default async function NovaFicha() {
  const u = await exigirArea("nutricao", "editar");
  if (!permite(u.perfil, "nut.nutricao", "cardapio")) notFound();
  return (
    <>
      <PageHead titulo="Nova ficha de preparo" kicker="Nutrição"><Link className="btn btn-ghost" href="/nutricao/fichas">Voltar</Link></PageHead>
      <FichaForm inicial={null} itens={await itensDoCatalogo()} />
    </>
  );
}
