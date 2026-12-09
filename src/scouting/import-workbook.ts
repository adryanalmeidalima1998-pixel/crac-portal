import { parseSheet, type ParsedPlayer } from "./wyscout";

type Sheet = { sheet: string; data: unknown[][] };

export function parseScoutingWorkbook(sheets: Sheet[], allTabs: boolean, year: number) {
  const selected = allTabs ? sheets.filter((s) => s.data.length > 1) : sheets.slice(0, 1);
  if (!selected.length) return { error: "A planilha está vazia." } as const;

  const tabs: { name: string; players: ParsedPlayer[]; skipped: number }[] = [];
  for (const { sheet, data } of selected) {
    const parsed = parseSheet(data, year);
    if (parsed.missing.length) {
      return { error: `A aba «${sheet}» precisa das colunas: ${parsed.missing.join(", ")}.` } as const;
    }
    if (!parsed.players.length) return { error: `A aba «${sheet}» não tem atletas com minutagem válida.` } as const;
    tabs.push({ name: sheet, players: uniquePlayers(parsed.players), skipped: parsed.skipped });
  }
  return { tabs } as const;
}

export function uniquePlayers(players: ParsedPlayer[]) {
  const unique = new Map<string, ParsedPlayer>();
  for (const player of players) {
    const key = JSON.stringify([player.key, player.team]);
    const previous = unique.get(key);
    if (!previous || player.minutes > previous.minutes) unique.set(key, player);
  }
  return [...unique.values()];
}
