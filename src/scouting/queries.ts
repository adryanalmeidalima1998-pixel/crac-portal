import "server-only";
import { and, asc, desc, eq, gte, ilike, inArray, isNotNull, isNull, lte, or, sql, type SQL } from "drizzle-orm";
import { db, withTenant } from "@/scouting/db/client";
import { scoutDatasets, scoutLeagues, scoutPlayerMl, scoutPlayers, scoutReports, scoutWatch } from "@/scouting/db/schema";
import { requireModule, requireTenantUser } from "@/scouting/context";
import { POSITION_PROFILE } from "./metrics";
import { rankSimilarProfiles } from "./stats";
import { isPosGroup, type PosGroup } from "./wyscout";

export async function scoutContext(need: "read" | "write" | "manage" = "read") {
  const ctx = await requireTenantUser(need);
  await requireModule(ctx, "scouting");
  return ctx;
}

export const canImportScouting = (role: Awaited<ReturnType<typeof scoutContext>>["role"]) =>
  role === "owner" || role === "admin";

/**
 * Ligas que o clube enxerga: as dele e as compartilhadas (sem dono). No Athraven isso vinha do RLS por cliente;
 * no portal o banco é só do CRAC (migration 019 trava o resto), e o filtro fica explícito aqui também.
 */
export const ligaVisivel = (tenantId: string) => or(isNull(scoutLeagues.tenantId), eq(scoutLeagues.tenantId, tenantId));

export async function listScoutLeagues(tenantId: string) {
  return withTenant(db(), tenantId, (tx) =>
    tx.select().from(scoutLeagues).where(ligaVisivel(tenantId)).orderBy(asc(scoutLeagues.sortOrder), asc(scoutLeagues.name)),
  );
}

export type DatasetInfo = {
  id: string; season: string; rowCount: number; minMinutes: number; updatedAt: Date;
  leagueId: string; tenantId: string | null; slug: string; name: string; country: string; region: string; kind: string; sortOrder: number;
};

const datasetCols = {
  id: scoutDatasets.id, season: scoutDatasets.season, rowCount: scoutDatasets.rowCount, minMinutes: scoutDatasets.minMinutes, updatedAt: scoutDatasets.updatedAt,
  leagueId: scoutLeagues.id, tenantId: scoutLeagues.tenantId, slug: scoutLeagues.slug, name: scoutLeagues.name, country: scoutLeagues.country, region: scoutLeagues.region, kind: scoutLeagues.kind, sortOrder: scoutLeagues.sortOrder,
};

export async function listDatasets(tenantId: string): Promise<DatasetInfo[]> {
  return withTenant(db(), tenantId, (tx) =>
    tx.select(datasetCols).from(scoutDatasets).innerJoin(scoutLeagues, eq(scoutLeagues.id, scoutDatasets.leagueId))
      .where(ligaVisivel(tenantId)).orderBy(asc(scoutLeagues.sortOrder), desc(scoutDatasets.season)),
  );
}

export const playerCols = {
  id: scoutPlayers.id, datasetId: scoutPlayers.datasetId, playerKey: scoutPlayers.playerKey, name: scoutPlayers.name, team: scoutPlayers.team,
  positions: scoutPlayers.positions, posGroup: scoutPlayers.posGroup, age: scoutPlayers.age, birthYear: scoutPlayers.birthYear,
  marketValue: scoutPlayers.marketValue, contractEnd: scoutPlayers.contractEnd, matches: scoutPlayers.matches, minutes: scoutPlayers.minutes,
  foot: scoutPlayers.foot, height: scoutPlayers.height, nationality: scoutPlayers.nationality, score: scoutPlayers.score,
  pct: scoutPlayers.pct, metrics: scoutPlayers.metrics,
};
export type PlayerRow = {
  id: string; datasetId: string; playerKey: string; name: string; team: string; positions: string; posGroup: string | null; age: number | null;
  birthYear: number | null; marketValue: number | null; contractEnd: string | null; matches: number; minutes: number; foot: string | null;
  height: number | null; nationality: string | null; score: number | null; pct: Record<string, number>; metrics: Record<string, number>;
};

export async function datasetPlayers(tenantId: string, datasetId: string, group?: PosGroup | null): Promise<(PlayerRow & { archetype: string | null })[]> {
  return withTenant(db(), tenantId, (tx) =>
    tx.select({ ...playerCols, archetype: scoutPlayerMl.archetype }).from(scoutPlayers)
      .leftJoin(scoutPlayerMl, eq(scoutPlayerMl.playerId, scoutPlayers.id))
      .where(and(eq(scoutPlayers.datasetId, datasetId), group ? eq(scoutPlayers.posGroup, group) : undefined)),
  );
}

export type SearchFilters = {
  q?: string; datasets?: string[]; group?: string; ageMin?: number; ageMax?: number; minMinutes?: number; foot?: string;
  contractUntil?: number; valueMax?: number; nationality?: string; metric?: string; pctMin?: number; eligibleOnly?: boolean; archetype?: string; source?: "base" | "professional"; includeUnagedYouth?: boolean;
};

const n = (v: unknown) => (v === undefined || v === null || v === "" || !Number.isFinite(Number(v)) ? undefined : Number(v));
export function readFilters(sp: Record<string, string | string[] | undefined>): SearchFilters {
  const s = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string).trim() : undefined) || undefined;
  const ds = sp.liga === undefined ? undefined : (Array.isArray(sp.liga) ? sp.liga : [sp.liga]).filter((id) => /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id));
  return {
    q: s("q"), datasets: ds?.length ? ds : undefined, group: isPosGroup(s("grupo")) ? s("grupo") : undefined,
    ageMin: n(s("idade_min")), ageMax: n(s("idade_max")), minMinutes: n(s("minutos")), foot: ["direito", "esquerdo", "ambos"].includes(s("pe") ?? "") ? s("pe") : undefined,
    contractUntil: n(s("contrato")), valueMax: n(s("valor_max")), nationality: s("nac"), metric: s("metrica"), pctMin: n(s("pct_min")),
    eligibleOnly: s("todos") !== "1", archetype: s("arq")?.slice(0, 60),
  };
}

/** Busca na base inteira. Ordena pela métrica escolhida (percentil) ou pela nota do perfil. */
export async function searchPlayers(tenantId: string, f: SearchFilters, limit = 200) {
  const conds: (SQL | undefined)[] = [];
  if (f.q) {
    const like = `%${f.q.replace(/[%_]/g, "")}%`;
    conds.push(or(ilike(scoutPlayers.name, like), ilike(scoutPlayers.team, like)));
  }
  if (f.datasets) conds.push(inArray(scoutPlayers.datasetId, f.datasets));
  if (f.group) conds.push(eq(scoutPlayers.posGroup, f.group));
  if (f.ageMin !== undefined) conds.push(gte(scoutPlayers.age, f.ageMin));
  if (f.source === "base") conds.push(eq(scoutLeagues.kind, "base"));
  if (f.source === "professional") conds.push(sql`${scoutLeagues.kind} <> 'base'`);
  if (f.ageMax !== undefined) {
    const ageCeiling = lte(scoutPlayers.age, f.ageMax);
    conds.push(f.includeUnagedYouth && f.ageMin === undefined
      ? or(ageCeiling, and(eq(scoutLeagues.kind, "base"), sql`${scoutPlayers.age} IS NULL`))
      : ageCeiling);
  }
  if (f.minMinutes !== undefined) conds.push(gte(scoutPlayers.minutes, f.minMinutes));
  else if (f.eligibleOnly) conds.push(sql`${scoutPlayers.minutes} >= ${scoutDatasets.minMinutes}`);
  if (f.foot) conds.push(eq(scoutPlayers.foot, f.foot));
  if (f.contractUntil !== undefined) conds.push(lte(scoutPlayers.contractEnd, `${f.contractUntil}-12-31`));
  if (f.valueMax !== undefined) conds.push(or(lte(scoutPlayers.marketValue, f.valueMax), sql`${scoutPlayers.marketValue} IS NULL`));
  if (f.nationality) conds.push(ilike(scoutPlayers.nationality, `%${f.nationality.replace(/[%_]/g, "")}%`));
  const metric = f.metric && /^[a-z0-9_]+$/.test(f.metric) ? f.metric : undefined;
  const pctExpr = metric ? sql<number>`(${scoutPlayers.pct}->>${metric})::numeric` : null;
  if (pctExpr && f.pctMin !== undefined) conds.push(sql`${pctExpr} >= ${f.pctMin}`);
  if (pctExpr) conds.push(isNotNull(pctExpr));
  if (f.archetype) conds.push(eq(scoutPlayerMl.archetype, f.archetype));

  return withTenant(db(), tenantId, async (tx) => {
    const rows = await tx.select({ ...playerCols, league: scoutLeagues.name, season: scoutDatasets.season, leagueSlug: scoutLeagues.slug, minMin: scoutDatasets.minMinutes, archetype: scoutPlayerMl.archetype })
      .from(scoutPlayers)
      .innerJoin(scoutDatasets, eq(scoutDatasets.id, scoutPlayers.datasetId))
      .innerJoin(scoutLeagues, eq(scoutLeagues.id, scoutDatasets.leagueId))
      .leftJoin(scoutPlayerMl, eq(scoutPlayerMl.playerId, scoutPlayers.id))
      .where(and(...conds))
      .orderBy(pctExpr ? sql`${pctExpr} DESC NULLS LAST` : sql`${scoutPlayers.score} DESC NULLS LAST`, desc(scoutPlayers.minutes))
      .limit(limit + 1);
    return { rows: rows.slice(0, limit), more: rows.length > limit };
  });
}

export async function getPlayer(tenantId: string, id: string) {
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) return null;
  return withTenant(db(), tenantId, async (tx) => {
    const r = await tx.select({ ...playerCols, teamPeriod: scoutPlayers.teamPeriod, weight: scoutPlayers.weight, birthCountry: scoutPlayers.birthCountry, ...{ ds: datasetCols } })
      .from(scoutPlayers)
      .innerJoin(scoutDatasets, eq(scoutDatasets.id, scoutPlayers.datasetId))
      .innerJoin(scoutLeagues, eq(scoutLeagues.id, scoutDatasets.leagueId))
      .where(eq(scoutPlayers.id, id)).limit(1);
    return r[0] ?? null;
  });
}

/** Outras linhas do mesmo atleta (outras ligas, temporadas ou clubes no período). */
export async function appearances(tenantId: string, playerKey: string) {
  return withTenant(db(), tenantId, (tx) =>
    tx.select({ id: scoutPlayers.id, team: scoutPlayers.team, minutes: scoutPlayers.minutes, matches: scoutPlayers.matches, score: scoutPlayers.score, league: scoutLeagues.name, season: scoutDatasets.season, positions: scoutPlayers.positions })
      .from(scoutPlayers)
      .innerJoin(scoutDatasets, eq(scoutDatasets.id, scoutPlayers.datasetId))
      .innerJoin(scoutLeagues, eq(scoutLeagues.id, scoutDatasets.leagueId))
      .where(eq(scoutPlayers.playerKey, playerKey))
      .orderBy(desc(scoutDatasets.season), desc(scoutPlayers.minutes)),
  );
}

/** Perfis mais parecidos na base inteira, pela distância entre percentis do radar da posição. */
export async function similarPlayers(tenantId: string, p: { id: string; playerKey: string; posGroup: string | null; pct: Record<string, number> }, limit = 5) {
  const group: string | null = p.posGroup;
  if (!isPosGroup(group)) return [];
  const keys = POSITION_PROFILE[group].radar;
  const pool = await withTenant(db(), tenantId, (tx) =>
    tx.select({ id: scoutPlayers.id, playerKey: scoutPlayers.playerKey, name: scoutPlayers.name, team: scoutPlayers.team, age: scoutPlayers.age, minutes: scoutPlayers.minutes, score: scoutPlayers.score, pct: scoutPlayers.pct, league: scoutLeagues.name, season: scoutDatasets.season })
      .from(scoutPlayers)
      .innerJoin(scoutDatasets, eq(scoutDatasets.id, scoutPlayers.datasetId))
      .innerJoin(scoutLeagues, eq(scoutLeagues.id, scoutDatasets.leagueId))
      .where(and(eq(scoutPlayers.posGroup, group as string), sql`${scoutPlayers.minutes} >= ${scoutDatasets.minMinutes}`)),
  );
  return rankSimilarProfiles(p, pool, keys, limit);
}

export async function playersByIds(tenantId: string, ids: string[]) {
  const clean = [...new Set(ids.map((id) => id.toLowerCase()).filter((id) => /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)))].slice(0, 3);
  if (!clean.length) return [];
  const rows = await withTenant(db(), tenantId, (tx) =>
    tx.select({ ...playerCols, league: scoutLeagues.name, season: scoutDatasets.season })
      .from(scoutPlayers)
      .innerJoin(scoutDatasets, eq(scoutDatasets.id, scoutPlayers.datasetId))
      .innerJoin(scoutLeagues, eq(scoutLeagues.id, scoutDatasets.leagueId))
      .where(inArray(scoutPlayers.id, clean)),
  );
  return clean.map((id) => rows.find((r) => r.id === id)).filter((r): r is (typeof rows)[number] => !!r);
}

/** Linha mais recente de cada atleta (pela chave), para carteira e pareceres. */
export async function latestByKeys(tenantId: string, keys: string[]) {
  if (!keys.length) return new Map<string, { id: string; team: string; age: number | null; score: number | null; league: string; season: string; minutes: number; contractEnd: string | null; positions: string }>();
  const rows = await withTenant(db(), tenantId, (tx) =>
    tx.select({ key: scoutPlayers.playerKey, id: scoutPlayers.id, team: scoutPlayers.team, age: scoutPlayers.age, score: scoutPlayers.score, league: scoutLeagues.name, season: scoutDatasets.season, minutes: scoutPlayers.minutes, contractEnd: scoutPlayers.contractEnd, positions: scoutPlayers.positions })
      .from(scoutPlayers)
      .innerJoin(scoutDatasets, eq(scoutDatasets.id, scoutPlayers.datasetId))
      .innerJoin(scoutLeagues, eq(scoutLeagues.id, scoutDatasets.leagueId))
      .where(inArray(scoutPlayers.playerKey, keys))
      .orderBy(desc(scoutDatasets.season), desc(scoutPlayers.minutes)),
  );
  const map = new Map<string, (typeof rows)[number]>();
  for (const r of rows) if (!map.has(r.key)) map.set(r.key, r);
  return map;
}

export async function listWatch(tenantId: string) {
  return withTenant(db(), tenantId, (tx) => tx.select().from(scoutWatch).where(eq(scoutWatch.tenantId, tenantId)).orderBy(desc(scoutWatch.updatedAt)));
}
export async function watchOf(tenantId: string, key: string) {
  return withTenant(db(), tenantId, async (tx) => (await tx.select().from(scoutWatch).where(and(eq(scoutWatch.tenantId, tenantId), eq(scoutWatch.playerKey, key))).limit(1))[0] ?? null);
}
export async function listReports(tenantId: string, key?: string) {
  return withTenant(db(), tenantId, (tx) =>
    tx.select().from(scoutReports).where(and(eq(scoutReports.tenantId, tenantId), key ? eq(scoutReports.playerKey, key) : undefined)).orderBy(desc(scoutReports.createdAt)),
  );
}
export async function getReport(tenantId: string, id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  return withTenant(db(), tenantId, async (tx) => (await tx.select().from(scoutReports).where(and(eq(scoutReports.tenantId, tenantId), eq(scoutReports.id, id))).limit(1))[0] ?? null);
}

export async function leagueRankOf(tenantId: string, player: { id: string; datasetId: string; score: number | null; minutes: number }, minMinutes: number) {
  if (player.score === null || player.minutes < minMinutes) return null;
  const score = player.score;
  const [pool] = await withTenant(db(), tenantId, (tx) =>
    tx.select({
      better: sql<number>`count(*) filter (where ${scoutPlayers.score} > ${score})::int`,
      equal: sql<number>`count(*) filter (where ${scoutPlayers.score} = ${score})::int`,
      total: sql<number>`count(*)::int`,
    }).from(scoutPlayers)
      .where(and(eq(scoutPlayers.datasetId, player.datasetId), isNotNull(scoutPlayers.score), gte(scoutPlayers.minutes, minMinutes))),
  );
  return { rank: pool.better + 1, total: pool.total, pct: pool.total >= 3 ? Math.round((1 - (pool.better + pool.equal / 2) / pool.total) * 100) : null };
}
