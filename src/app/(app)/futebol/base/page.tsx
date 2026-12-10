import { ElencoDaEquipe } from "../elenco-equipe";

export const metadata = { title: "Base" };
export default async function Page({ searchParams }: { searchParams: Promise<{ equipe?: string }> }) {
  return ElencoDaEquipe({ sp: { ...(await searchParams), tipo: "base" } });
}
