import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead } from "@/components/ui";
import { ExercicioForm } from "@/components/futebol-forms";
import { permite } from "@/lib/permissoes";
import { exigirArea } from "@/server/auth";
import { minhasEquipes } from "@/server/futebol/elenco";

export const metadata = { title: "Novo exercício" };
export default async function NovoExercicio() {
  const u = await exigirArea("elenco");
  if (!permite(u.perfil, "fut.futebol", "programar")) notFound();
  return (<><PageHead titulo="Novo exercício" kicker="Biblioteca"><Link className="btn btn-ghost" href="/futebol/exercicios">Voltar</Link></PageHead>
    <ExercicioForm inicial={null} equipes={await minhasEquipes(u)} todas={permite(u.perfil, "fut.futebol", "ver_todas")} /></>);
}
