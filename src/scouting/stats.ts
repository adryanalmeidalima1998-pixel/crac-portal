import { METRICS, POSITION_PROFILE, type Metric } from "./metrics";
import { POS_GROUP_KEYS, type PosGroup } from "./wyscout";

/**
 * Régua de comparação: cada atleta é comparado só com quem joga na mesma função, na mesma liga e
 * temporada. Minutagem mínima sugerida = 30% da maior minutagem da base, em múltiplos de 90 (mín. 270).
 */
export function suggestedMinMinutes(minutes: number[]): number {
  const max = Math.max(0, ...minutes);
  if (!max) return 0;
  return Math.max(270, Math.round((max * 0.3) / 90) * 90);
}

type Row = { posGroup: string | null; minutes: number; metrics: Record<string, number> };

/** Percentil 0..100 (posição média nos empates), invertido quando menor é melhor. */
export function percentile(value: number, pool: number[], higherIsBetter = true): number {
  if (!pool.length) return 0;
  let below = 0;
  let equal = 0;
  for (const v of pool) {
    if (v < value) below++;
    else if (v === value) equal++;
  }
  const p = ((below + equal * 0.5) / pool.length) * 100;
  return Math.round(higherIsBetter ? p : 100 - p);
}

export function attemptsOk(metric: Metric, metrics: Record<string, number>): boolean {
  if (!metric.attempts) return true;
  const n = metrics[metric.attempts.key];
  return Number.isFinite(n) && n >= metric.attempts.min;
}

/**
 * Calcula percentis e nota de cada atleta dentro do grupo posicional da base.
 * Quem está abaixo da minutagem mínima recebe percentil contra o grupo elegível, mas não entra no grupo.
 * A nota é a média dos percentis do perfil da posição (radar), só com métricas válidas.
 */
export function computeDatasetStats<T extends Row>(rows: T[], minMinutes: number): { pct: Record<string, number>; score: number | null }[] {
  const out = rows.map(() => ({ pct: {} as Record<string, number>, score: null as number | null }));
  const metricList = Object.values(METRICS);
  for (const g of POS_GROUP_KEYS) {
    const idx = rows.map((r, i) => (r.posGroup === g ? i : -1)).filter((i) => i >= 0);
    if (!idx.length) continue;
    const eligible = idx.filter((i) => rows[i].minutes >= minMinutes);
    const base = eligible.length >= 5 ? eligible : idx;
    for (const m of metricList) {
      const poolRows = m.type === "total" ? idx : base;
      const pool = poolRows.filter((i) => Number.isFinite(rows[i].metrics[m.key]) && attemptsOk(m, rows[i].metrics)).map((i) => rows[i].metrics[m.key]);
      if (pool.length < 3) continue;
      for (const i of idx) {
        const v = rows[i].metrics[m.key];
        if (!Number.isFinite(v) || !attemptsOk(m, rows[i].metrics)) continue;
        out[i].pct[m.key] = percentile(v, pool, m.higherIsBetter);
      }
    }
    const radar = POSITION_PROFILE[g as PosGroup].radar;
    for (const i of idx) {
      const vals = radar.map((k) => out[i].pct[k]).filter((v): v is number => Number.isFinite(v));
      out[i].score = vals.length >= 3 ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) : null;
    }
  }
  return out;
}

/** Distância entre perfis (percentis do radar da posição). Menor = mais parecido. */
export function profileDistance(a: Record<string, number>, b: Record<string, number>, keys: string[]): number | null {
  let sum = 0;
  let n = 0;
  for (const k of keys) {
    if (!Number.isFinite(a[k]) || !Number.isFinite(b[k])) continue;
    sum += (a[k] - b[k]) ** 2;
    n++;
  }
  return n >= Math.min(4, keys.length) ? Math.sqrt(sum / n) : null;
}

/** Similaridade 0..100 a partir da distância média em pontos de percentil. */
export const similarity = (d: number) => Math.max(0, Math.round(100 - d));

type ProfileScore = { id: string; score: number | null; minutes: number };

/** Posição e percentil da nota de perfil contra a liga inteira, com empates na mesma posição. */
export function leagueProfileRanks(players: ProfileScore[], minMinutes: number) {
  const eligible = players.filter((p): p is ProfileScore & { score: number } =>
    p.score !== null && Number.isFinite(p.score) && p.minutes >= minMinutes,
  ).sort((a, b) => b.score - a.score);
  const ranks = new Map<string, { rank: number; pct: number | null }>();
  for (let start = 0; start < eligible.length;) {
    let end = start + 1;
    while (end < eligible.length && eligible[end].score === eligible[start].score) end++;
    const pct = eligible.length >= 3 ? Math.round((1 - (start + end) / (2 * eligible.length)) * 100) : null;
    for (const p of eligible.slice(start, end)) ranks.set(p.id, { rank: start + 1, pct });
    start = end;
  }
  return ranks;
}

/** Compara perfis em uma posição e escolhe uma ocorrência por atleta. */
export function rankSimilarProfiles<T extends {
  id: string; playerKey: string; pct: Record<string, number>; minutes: number; season: string;
}>(reference: { playerKey: string; pct: Record<string, number> }, pool: T[], keys: string[], limit = 5) {
  const ranked = pool.flatMap((p) => {
    const distance = p.playerKey === reference.playerKey ? null : profileDistance(reference.pct, p.pct, keys);
    return distance === null ? [] : [{ ...p, distance, sim: similarity(distance) }];
  }).sort((a, b) => a.distance - b.distance || b.minutes - a.minutes || b.season.localeCompare(a.season) || a.id.localeCompare(b.id));
  const unique = new Map<string, (typeof ranked)[number]>();
  for (const row of ranked) {
    if (!unique.has(row.playerKey)) unique.set(row.playerKey, row);
    if (unique.size >= limit) break;
  }
  return [...unique.values()];
}

export function metricDistribution(input: number[]) {
  const sorted = input.filter(Number.isFinite).sort((a, b) => a - b);
  if (!sorted.length) return null;
  const quantile = (part: number) => {
    const index = (sorted.length - 1) * part;
    const lower = Math.floor(index);
    return sorted[lower] + (sorted[Math.ceil(index)] - sorted[lower]) * (index - lower);
  };
  const mean = sorted.reduce((sum, value) => sum + value, 0) / sorted.length;
  return { count: sorted.length, min: sorted[0], p10: quantile(.1), p25: quantile(.25), median: quantile(.5),
    p75: quantile(.75), p90: quantile(.9), max: sorted.at(-1)!, mean,
    sd: Math.sqrt(sorted.reduce((sum, value) => sum + (value - mean) ** 2, 0) / sorted.length) };
}
