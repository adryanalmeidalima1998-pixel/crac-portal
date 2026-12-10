import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead } from "@/components/ui";
import { CardapioForm } from "@/components/nutricao-forms";
import { hojeBR } from "@/lib/periodo";
import { permite } from "@/lib/permissoes";
import { exigirArea } from "@/server/auth";
import { listarFichas } from "@/server/nutricao/cardapios";

export const metadata = { title: "Novo cardápio" };
export default async function NovoCardapio({ searchParams }: { searchParams: Promise<{ data?: string }> }) {
  const u = await exigirArea("nutricao", "editar");
  if (!permite(u.perfil, "nut.nutricao", "cardapio")) notFound();
  const fichas = await listarFichas(u);
  const sp = await searchParams;
  return (
    <>
      <PageHead titulo="Novo cardápio" kicker="Refeições, fichas de preparo e porções"><Link className="btn btn-ghost" href="/nutricao/cardapios">Voltar</Link></PageHead>
      {fichas.length === 0 ? <p className="alert alert-info">Cadastre antes as fichas de preparo (<Link href="/nutricao/fichas/nova">nova ficha</Link>).</p>
        : <CardapioForm chave={randomUUID()} fichas={fichas} inicial={{ id: null, data: sp.data && /^\d{4}-\d{2}-\d{2}$/.test(sp.data) ? sp.data : hojeBR().iso, publico: "profissional", observacao: null, refeicoes: [] }} />}
    </>
  );
}
