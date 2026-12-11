import "@/gfc/reset.css";
import "@/gfc/gfc.css";
import { notFound, redirect } from "next/navigation";
import { exigirLogin, pode } from "@/server/auth";
import { podeSaude } from "@/server/saude/disponibilidade";
import DmPage from "./DmPage";
import { listarTemporadas, temporadaAtual } from "@/server/configuracao";

export const metadata = { title: "Departamento médico" };

export default async function Page() {
  const u = await exigirLogin();
  if (!pode(u, "dm")) {
    if (podeSaude(u, "tratamentos")) redirect("/saude/tratamentos");
    notFound();
  }
  const [lista, atual] = await Promise.all([listarTemporadas(), temporadaAtual()]);
  const temporadas = [...new Set([atual, ...lista.map((t) => t.ano)])].sort((a, b) => b - a).map(String);
  return <DmPage podeEditar={pode(u, "dm", "editar")} temporadas={temporadas} temporadaAtual={String(atual)} />;
}
