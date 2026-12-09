import "server-only";
import { eq, sql } from "drizzle-orm";
import type { Tx } from "@/scouting/db/core";
import { scoutDatasets, scoutPlayers, type ScoutFile } from "@/scouting/db/schema";
import type { ParsedPlayer } from "./wyscout";
import { computeDatasetStats, suggestedMinMinutes } from "./stats";

type DbRow = typeof scoutPlayers.$inferInsert;

function toRow(datasetId: string, p: ParsedPlayer): DbRow {
  return {
    datasetId, playerKey: p.key, name: p.name, team: p.team, teamPeriod: p.teamPeriod, positions: p.positions, posGroup: p.posGroup,
    age: p.age, birthYear: p.birthYear, marketValue: p.marketValue, contractEnd: p.contractEnd, matches: p.matches, minutes: p.minutes,
    foot: p.foot, height: p.height, weight: p.weight, nationality: p.nationality, birthCountry: p.birthCountry, onLoan: p.onLoan,
    metrics: p.metrics, pct: {}, score: null,
  };
}

/** Recalcula minutagem mínima, percentis e notas da base inteira (liga + temporada). */
async function recompute(tx: Tx, datasetId: string) {
  const rows = await tx.select({ id: scoutPlayers.id, posGroup: scoutPlayers.posGroup, minutes: scoutPlayers.minutes, metrics: scoutPlayers.metrics })
    .from(scoutPlayers).where(eq(scoutPlayers.datasetId, datasetId));
  const minMinutes = suggestedMinMinutes(rows.map((r) => r.minutes));
  const stats = computeDatasetStats(rows, minMinutes);
  // Atualização em lote: um UPDATE ... FROM (VALUES ...) por bloco de 200 atletas.
  for (let i = 0; i < rows.length; i += 200) {
    const chunk = rows.slice(i, i + 200);
    const values = sql.join(chunk.map((r, j) => sql`(${r.id}::uuid, ${JSON.stringify(stats[i + j].pct)}::jsonb, ${stats[i + j].score}::numeric)`), sql`, `);
    await tx.execute(sql`UPDATE scout_players p SET pct = v.pct, score = v.score FROM (VALUES ${values}) AS v(id, pct, score) WHERE p.id = v.id`);
  }
  await tx.update(scoutDatasets).set({ rowCount: rows.length, minMinutes, updatedAt: new Date() }).where(eq(scoutDatasets.id, datasetId));
  return { rows: rows.length, minMinutes };
}

export async function storeDataset(
  tx: Tx, leagueId: string, season: string, mode: ScoutFile["mode"], filename: string, players: ParsedPlayer[],
) {
  // O upsert serializa duas importações concorrentes para a mesma liga e temporada.
  const [dataset] = await tx.insert(scoutDatasets)
    .values({ leagueId, season, rowCount: 0, minMinutes: 0, files: [] })
    .onConflictDoUpdate({ target: [scoutDatasets.leagueId, scoutDatasets.season], set: { updatedAt: new Date() } })
    .returning();
  if (mode === "replace") await tx.delete(scoutPlayers).where(eq(scoutPlayers.datasetId, dataset.id));
  for (let i = 0; i < players.length; i += 250) {
    await tx.insert(scoutPlayers).values(players.slice(i, i + 250).map((p) => toRow(dataset.id, p)))
      .onConflictDoUpdate({
        target: [scoutPlayers.datasetId, scoutPlayers.playerKey, scoutPlayers.team],
        set: {
          name: sql`excluded.name`, teamPeriod: sql`excluded.team_period`, positions: sql`excluded.positions`, posGroup: sql`excluded.pos_group`,
          age: sql`excluded.age`, birthYear: sql`excluded.birth_year`, marketValue: sql`excluded.market_value`, contractEnd: sql`excluded.contract_end`,
          matches: sql`excluded.matches`, minutes: sql`excluded.minutes`, foot: sql`excluded.foot`, height: sql`excluded.height`, weight: sql`excluded.weight`,
          nationality: sql`excluded.nationality`, birthCountry: sql`excluded.birth_country`, onLoan: sql`excluded.on_loan`, metrics: sql`excluded.metrics`,
        },
      });
  }
  const files: ScoutFile[] = [...(mode === "replace" ? [] : dataset.files), { name: filename.slice(0, 120), rows: players.length, mode: mode, at: new Date().toISOString() }];
  await tx.update(scoutDatasets).set({ files }).where(eq(scoutDatasets.id, dataset.id));
  return recompute(tx, dataset.id);
}

