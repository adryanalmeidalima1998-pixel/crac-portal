import "@/gfc/reset.css";
import "@/gfc/gfc.css";
import { exigirArea, pode } from "@/server/auth";
import ElencoPage from "./ElencoPage";

export const metadata = { title: "Elenco" };

export default async function Page() {
  const u = await exigirArea("elenco");
  return <ElencoPage podeEditar={pode(u, "elenco", "editar")} />;
}
