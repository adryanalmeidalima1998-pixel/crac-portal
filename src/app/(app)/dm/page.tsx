import "@/gfc/reset.css";
import "@/gfc/gfc.css";
import { editaSaude, exigirSaude } from "@/server/auth";
import DmPage from "./DmPage";

export const metadata = { title: "Departamento médico" };

export default async function Page() {
  const u = await exigirSaude();
  return <DmPage podeEditar={editaSaude(u)} />;
}
