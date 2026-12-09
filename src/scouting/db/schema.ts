// Tabelas do scouting no banco do portal (drizzle só para este módulo; o resto do portal usa SQL direto).
import {
  boolean,
  date,
  integer,
  jsonb,
  numeric,
  pgTable,
  smallint,
  text,
  timestamp,
  uuid,
  bigserial,
} from "drizzle-orm/pg-core";

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

/** Auditoria do portal (tabela "auditoria"). */
export const auditoria = pgTable("auditoria", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  usuarioId: uuid("usuario_id"),
  acao: text("acao").notNull(),
  alvo: text("alvo"),
  detalhes: jsonb("detalhes").$type<Record<string, unknown>>().notNull(),
});

/** Usuários do portal (só leitura aqui). */
export const usuarios = pgTable("usuarios", {
  id: uuid("id").primaryKey(),
  email: text("email").notNull(),
  nome: text("nome").notNull(),
  perfil: text("perfil").notNull(),
  ativo: boolean("ativo").notNull(),
});

// ─── Scouting ───
export const scoutLeagues = pgTable("scout_leagues", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id"),
  slug: text("slug").notNull(),
  name: text("name").notNull(),
  country: text("country").notNull(),
  region: text("region").notNull(),
  kind: text("kind").$type<"liga" | "copa" | "base">().notNull(),
  sortOrder: integer("sort_order").notNull(),
  createdAt: createdAt(),
});

export type ScoutFile = { name: string; rows: number; mode: "replace" | "append"; at: string };
export const scoutDatasets = pgTable("scout_datasets", {
  id: uuid("id").primaryKey().defaultRandom(),
  leagueId: uuid("league_id").notNull(),
  season: text("season").notNull(),
  rowCount: integer("row_count").notNull(),
  minMinutes: integer("min_minutes").notNull(),
  files: jsonb("files").$type<ScoutFile[]>().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  createdAt: createdAt(),
});

export const scoutPlayers = pgTable("scout_players", {
  id: uuid("id").primaryKey().defaultRandom(),
  datasetId: uuid("dataset_id").notNull(),
  playerKey: text("player_key").notNull(),
  name: text("name").notNull(),
  team: text("team").notNull(),
  teamPeriod: text("team_period"),
  positions: text("positions").notNull(),
  posGroup: text("pos_group"),
  age: integer("age"),
  birthYear: integer("birth_year"),
  marketValue: numeric("market_value", { mode: "number" }),
  contractEnd: date("contract_end"),
  matches: integer("matches").notNull(),
  minutes: integer("minutes").notNull(),
  foot: text("foot"),
  height: integer("height"),
  weight: integer("weight"),
  nationality: text("nationality"),
  birthCountry: text("birth_country"),
  onLoan: boolean("on_loan"),
  metrics: jsonb("metrics").$type<Record<string, number>>().notNull(),
  pct: jsonb("pct").$type<Record<string, number>>().notNull(),
  score: numeric("score", { mode: "number" }),
});

export const scoutWatch = pgTable("scout_watch", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  playerKey: text("player_key").notNull(),
  name: text("name").notNull(),
  team: text("team"),
  posGroup: text("pos_group"),
  list: text("list").$type<"carteira" | "alvo" | "monitorar">().notNull(),
  observationStage: text("observation_stage").$type<"pra_ver"|"observando"|"parecer_pronto">(),
  observationReason: text("observation_reason"),
  observationNext: text("observation_next"),
  observationMatchId: text("observation_match_id"),
  observationOwner: uuid("observation_owner"),
  notes: text("notes"),
  createdBy: uuid("created_by"),
  createdAt: createdAt(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const scoutReports = pgTable("scout_reports", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  playerKey: text("player_key").notNull(),
  playerName: text("player_name").notNull(),
  decision: text("decision").$type<"recomendo" | "acompanharia" | "nao_recomendo">().notNull(),
  levelNow: text("level_now"),
  projection: text("projection"),
  ceiling: text("ceiling"),
  confidence: text("confidence").$type<"alta" | "moderada" | "baixa">().notNull(),
  profile: text("profile"),
  qualities: text("qualities"),
  attention: text("attention"),
  fit: text("fit"),
  videoCheck: text("video_check"),
  createdBy: uuid("created_by"),
  createdAt: createdAt(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// ─── Scouting ML (gravado pelo serviço Python) ───
export type MlCluster = { index: number; label: string; match: number; size: number; traits: string[]; centroid: Record<string, number> };
export const scoutMlRuns = pgTable("scout_ml_runs", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id"),
  status: text("status").$type<"running" | "ok" | "error">().notNull(),
  trigger: text("trigger").notNull(),
  summary: jsonb("summary").$type<{ version?: string; players?: number; seconds?: number; groups?: Record<string, { players: number; trained: boolean; n_train?: number; k?: number; silhouette?: number | null; pca_variance?: number; reason?: string }> }>().notNull(),
  error: text("error"),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
});

export const scoutModels = pgTable("scout_models", {
  id: uuid("id").primaryKey().defaultRandom(),
  runId: uuid("run_id").notNull(),
  kind: text("kind").$type<"archetypes" | "similarity" | "map">().notNull(),
  posGroup: text("pos_group").notNull(),
  nTrain: integer("n_train").notNull(),
  params: jsonb("params").$type<Record<string, unknown>>().notNull(),
  metrics: jsonb("metrics").$type<Record<string, unknown>>().notNull(),
  clusters: jsonb("clusters").$type<MlCluster[]>().notNull(),
  createdAt: createdAt(),
});

export const scoutPlayerMl = pgTable("scout_player_ml", {
  playerId: uuid("player_id").primaryKey(),
  runId: uuid("run_id").notNull(),
  archetype: text("archetype"),
  archetypeProb: numeric("archetype_prob", { mode: "number" }),
  cluster: smallint("cluster"),
  traits: jsonb("traits").$type<string[]>().notNull(),
  mapX: numeric("map_x", { mode: "number" }),
  mapY: numeric("map_y", { mode: "number" }),
  inTraining: boolean("in_training").notNull(),
});

export const scoutSimilar = pgTable("scout_similar", {
  playerId: uuid("player_id").notNull(),
  rank: smallint("rank").notNull(),
  similarId: uuid("similar_id").notNull(),
  score: smallint("score").notNull(),
});

export const scoutCollections = pgTable("scout_collections", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  kind: text("kind").$type<"lista" | "shadow">().notNull(),
  name: text("name").notNull(),
  notes: text("notes").notNull().default(""),
  formation: text("formation").$type<"4-3-3" | "4-2-3-1" | "4-4-2">(),
  createdBy: uuid("created_by"),
  createdAt: createdAt(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const scoutCollectionPlayers = pgTable("scout_collection_players", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  collectionId: uuid("collection_id").notNull(),
  playerKey: text("player_key").notNull(),
  name: text("name").notNull(),
  team: text("team").notNull(),
  positions: text("positions").notNull(),
  slot: text("slot"),
  priority: integer("priority").notNull().default(1),
  notes: text("notes").notNull().default(""),
  createdAt: createdAt(),
});
