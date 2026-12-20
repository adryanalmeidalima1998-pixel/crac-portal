import { notFound } from "next/navigation";
import { exigirLogin } from "@/server/auth";
import { consultaEstudo } from "@/server/estudo-goiano";
import { Estudo } from "@/components/custo-goiano";
import { salvar } from "./salvar";
export const metadata = { title: "Projeção e captação" };
export default async function Custos() {
  const e = await consultaEstudo(await exigirLogin());
  if (!e) notFound();
  return <Estudo {...e} salvar={salvar} />;
}
