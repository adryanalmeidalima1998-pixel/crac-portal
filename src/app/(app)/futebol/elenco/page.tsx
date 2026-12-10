import { ElencoDaEquipe } from "../elenco-equipe";

export const metadata = { title: "Elenco" };

/** Elenco por equipe (Profissional ou Base), no campograma por posição e em lista. Fonte: cadastro do Elenco (squad). */
export default async function ElencoFutebol({ searchParams }: { searchParams: Promise<{ tipo?: string; equipe?: string }> }) {
  return ElencoDaEquipe({ sp: await searchParams });
}
