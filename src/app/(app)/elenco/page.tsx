import "@/gfc/reset.css";
import "@/gfc/gfc.css";
import { editaSaude, exigirSaude } from "@/server/auth";
import ElencoPage from "./ElencoPage";

export const metadata = { title: "Elenco" };

export default async function Page() {
  const u = await exigirSaude();
  return <ElencoPage podeEditar={editaSaude(u)} />;
}
