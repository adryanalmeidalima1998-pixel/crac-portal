import "server-only";
import { and, asc, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { db, withTenant } from "@/scouting/db/client";
import { scoutDatasets, scoutLeagues, scoutMlRuns, scoutModels, scoutPlayerMl, scoutPlayers, scoutSimilar } from "@/scouting/db/schema";

/** Último treino concluído com sucesso: é ele que as telas mostram. */
export async function lastOkRun(tenantId: string, scope?: "private" | "shared") {
  return withTenant(db(), tenantId, async (tx) =>
    (await tx.select().from(scoutMlRuns).where(and(eq(scoutMlRuns.status, "ok"), scope === "private" ? eq(scoutMlRuns.tenantId, tenantId)
      : scope === "shared" ? isNull(scoutMlRuns.tenantId)
      : or(eq(scoutMlRuns.tenantId, tenantId), isNull(scoutMlRuns.tenantId))))
      .orderBy(sql`${scoutMlRuns.tenantId} IS NULL`, desc(scoutMlRuns.startedAt)).limit(1))[0] ?? null,
  );
}

export async function modelsOf(tenantId: string, runId: string, group?: string) {
  return withTenant(db(), tenantId, (tx) =>
    tx.select().from(scoutModels).where(and(eq(scoutModels.runId, runId), group ? eq(scoutModels.posGroup, group) : undefined)),
  );
}

export async function mlOf(tenantId: string, playerId: string) {
  return withTenant(db(), tenantId, async (tx) => (await tx.select().from(scoutPlayerMl).where(eq(scoutPlayerMl.playerId, playerId)).limit(1))[0] ?? null);
}

export async function mlMap(tenantId: string, ids: string[]) {
  if (!ids.length) return new Map<string, { archetype: string | null; prob: number | null }>();
  const rows = await withTenant(db(), tenantId, (tx) =>
    tx.select({ id: scoutPlayerMl.playerId, archetype: scoutPlayerMl.archetype, prob: scoutPlayerMl.archetypeProb }).from(scoutPlayerMl).where(inArray(scoutPlayerMl.playerId, ids)),
  );
  return new Map(rows.map((r) => [r.id, { archetype: r.archetype, prob: r.prob }]));
}

/** Vizinhos calculados pelo modelo (PCA + distância), já na ordem de semelhança. */
export async function mlSimilar(tenantId: string, playerId: string) {
  return withTenant(db(), tenantId, (tx) =>
    tx.select({ id: scoutPlayers.id, name: scoutPlayers.name, team: scoutPlayers.team, age: scoutPlayers.age, score: scoutPlayers.score, sim: scoutSimilar.score, league: scoutLeagues.name, season: scoutDatasets.season, archetype: scoutPlayerMl.archetype })
      .from(scoutSimilar)
      .innerJoin(scoutPlayers, eq(scoutPlayers.id, scoutSimilar.similarId))
      .innerJoin(scoutDatasets, eq(scoutDatasets.id, scoutPlayers.datasetId))
      .innerJoin(scoutLeagues, eq(scoutLeagues.id, scoutDatasets.leagueId))
      .leftJoin(scoutPlayerMl, eq(scoutPlayerMl.playerId, scoutPlayers.id))
      .where(eq(scoutSimilar.playerId, playerId))
      .orderBy(asc(scoutSimilar.rank)),
  );
}

export async function mapPoints(tenantId: string, runId: string, group: string, datasetId?: string, includePercentiles = false) {
  return withTenant(db(), tenantId, (tx) =>
    tx.select({ id: scoutPlayers.id, playerKey: scoutPlayers.playerKey, name: scoutPlayers.name, team: scoutPlayers.team, age: scoutPlayers.age, minutes: scoutPlayers.minutes, score: scoutPlayers.score, x: scoutPlayerMl.mapX, y: scoutPlayerMl.mapY, archetype: scoutPlayerMl.archetype, prob: scoutPlayerMl.archetypeProb, inTraining: scoutPlayerMl.inTraining, cluster: scoutPlayerMl.cluster, pct: includePercentiles ? scoutPlayers.pct : sql<Record<string, number>>`'{}'::jsonb`, league: scoutLeagues.name, season: scoutDatasets.season })
      .from(scoutPlayerMl)
      .innerJoin(scoutPlayers, eq(scoutPlayers.id, scoutPlayerMl.playerId))
      .innerJoin(scoutDatasets, eq(scoutDatasets.id, scoutPlayers.datasetId))
      .innerJoin(scoutLeagues, eq(scoutLeagues.id, scoutDatasets.leagueId))
      .where(and(eq(scoutPlayerMl.runId, runId), eq(scoutPlayers.posGroup, group), datasetId ? eq(scoutPlayers.datasetId, datasetId) : undefined)),
  );
}

export async function archetypeNames(tenantId: string) {
  const run = await lastOkRun(tenantId);
  if (!run) return [] as { group: string; label: string }[];
  const models = await modelsOf(tenantId, run.id);
  return models.filter((m) => m.kind === "archetypes").flatMap((m) => m.clusters.map((c) => ({ group: m.posGroup, label: c.label })));
}
