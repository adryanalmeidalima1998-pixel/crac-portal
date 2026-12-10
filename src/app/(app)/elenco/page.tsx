import "@/gfc/reset.css";
import "@/gfc/gfc.css";
import { exigirArea, pode } from "@/server/auth";
import ElencoPage from "./ElencoPage";

export const metadata = { title: "Elenco" };

export default async function Page() {
  // Cadastro do elenco é tela de edição; a comissão técnica consulta as suas equipes em Futebol > Profissional/Base.
  const u = await exigirArea("elenco", "editar");
  return <ElencoPage podeEditar={pode(u, "elenco", "editar")} />;
}
