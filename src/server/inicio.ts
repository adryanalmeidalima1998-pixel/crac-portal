import "server-only";
import { addDias, focoDe } from "@/lib/futebol/microciclo";
import { hojeBR } from "@/lib/periodo";
import type { Usuario } from "./auth";
import { agenda } from "./futebol/programacao";
import { minhasEquipes } from "./futebol/elenco";

export async function agendaDoInicio(u: Usuario) {
  const profissional = (await minhasEquipes(u)).find((e) => e.codigo === "PRO" && e.tipo === "profissional");
  if (!profissional) return null;

  const hoje = hojeBR().iso;
  const { sessoes, jogos } = await agenda(u, { equipe: profissional.id, de: hoje, ate: addDias(hoje, 7) });
  const proximos = [
    ...sessoes.filter((s) => s.status === "planejada").map((s) => ({
      titulo: focoDe(s.tipo, s.valencia)?.label ?? (s.tipo === "goleiros" ? "Treino de goleiros" : "Treino de campo"),
      tipo: "Treino",
      href: `/futebol/sessoes/${s.id}`,
      data: s.data, hora: s.horario, local: s.local,
    })),
    ...jogos.filter((j) => j.status === "agendado").map((j) => ({
      titulo: j.mando === "fora" ? `${j.adversario} x CRAC` : `CRAC x ${j.adversario}`,
      tipo: j.competicao || "Jogo",
      href: `/futebol/jogos/${j.id}`,
      data: j.data, hora: j.horario, local: j.local,
    })),
  ];
  return proximos.sort((a, b) => (a.data + (a.hora ?? "24:00")).localeCompare(b.data + (b.hora ?? "24:00"))).slice(0, 3);
}
