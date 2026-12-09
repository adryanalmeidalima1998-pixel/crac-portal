import "@/gfc/reset.css";
import "@/gfc/gfc.css";
import { exigirArea, pode } from "@/server/auth";
import DmPage from "./DmPage";

export const metadata = { title: "Departamento médico" };

export default async function Page() {
  const u = await exigirArea("dm");
  return <DmPage podeEditar={pode(u, "dm", "editar")} />;
}
