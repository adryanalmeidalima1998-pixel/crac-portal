import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead } from "@/components/ui";
import { ExercicioForm } from "@/components/futebol-forms";
import { permite } from "@/lib/permissoes";
import { exigirArea } from "@/server/auth";
import { minhasEquipes } from "@/server/futebol/elenco";
import { biblioteca } from "@/server/futebol/programacao";

export const metadata = { title: "Exercício" };
export default async function Exercicio({ params }: { params: Promise<{ id: string }> }) {
  const u = await exigirArea("elenco");
  if (!permite(u.perfil, "fut.futebol", "programar")) notFound();
  const id = (await params).id;
  const x = (await biblioteca(u, { arquivados: true })).find((e) => e.id === id);
  if (!x) notFound();
  return (<><PageHead titulo={x.titulo} kicker="Biblioteca de exercícios"><Link className="btn btn-ghost" href="/futebol/exercicios">Voltar</Link></PageHead>
    <ExercicioForm inicial={x} equipes={await minhasEquipes(u)} todas={permite(u.perfil, "fut.futebol", "ver_todas")} /></>);
}
