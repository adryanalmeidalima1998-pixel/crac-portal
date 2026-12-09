import { exigirArea } from "@/server/auth";

/** Relatório de monitoramento em A4, fora do menu do portal (para imprimir ou salvar em PDF). */
export default async function RelatorioLayout({ children }: { children: React.ReactNode }) {
  await exigirArea("scouting");
  return children;
}
