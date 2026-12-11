import "@/gfc/reset.css";
import "@/gfc/gfc.css";
import { notFound, redirect } from "next/navigation";
import { exigirLogin, pode } from "@/server/auth";
import { podeSaude } from "@/server/saude/disponibilidade";
import DmPage from "./DmPage";

export const metadata = { title: "Departamento médico" };

export default async function Page() {
  const u = await exigirLogin();
  if (!pode(u, "dm")) {
    if (podeSaude(u, "tratamentos")) redirect("/saude/tratamentos");
    notFound();
  }
  return <DmPage podeEditar={pode(u, "dm", "editar")} />;
}
