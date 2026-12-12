import { ElencoDaEquipe } from "../elenco-equipe";

export const metadata = { title: "Profissional" };
export default async function Page({ searchParams }: { searchParams: Promise<{ equipe?: string; temporada?:string }> }) {
  return ElencoDaEquipe({ sp: { ...(await searchParams), tipo: "profissional" } });
}
