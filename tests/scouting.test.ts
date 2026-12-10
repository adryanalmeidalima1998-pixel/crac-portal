/**
 * Etapa 11: régua do Scouting (percentis, nota, ranking por perfil e similaridade).
 * Os mesmos dados fictícios passam pelo código do CRAC e, quando o repositório de referência está ao lado
 * (athraven-platform/src/products/scouting), pelo código de lá: o resultado tem de ser idêntico.
 */
import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { computeDatasetStats, leagueProfileRanks, percentile, profileDistance, suggestedMinMinutes } from "@/scouting/stats";
import { METRICS, POSITION_PROFILE } from "@/scouting/metrics";
import { POS_GROUP_KEYS } from "@/scouting/wyscout";
import { rankTacticalProfile, TACTICAL_PROFILES } from "@/scouting/tactical-profiles";
import { CLUBE_ID } from "@/scouting/context";
import { readFileSync } from "node:fs";

/** Gerador determinístico (mesmos dados a cada execução). */
function rng(seed: number) { return () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; }; }
function base(n = 140, seed = 7) {
  const r = rng(seed);
  return Array.from({ length: n }, (_, i) => {
    const metrics: Record<string, number> = {};
    for (const m of Object.values(METRICS)) metrics[m.key] = Math.round((m.type === "percent" ? r() * 100 : r() * 12) * 100) / 100;
    return { id: `a${i}`, playerKey: `k${i}`, posGroup: POS_GROUP_KEYS[i % POS_GROUP_KEYS.length], minutes: Math.round(200 + r() * 2800), metrics };
  });
}

describe("régua do scouting", () => {
  it("percentil com empates e métrica em que menor é melhor", () => {
    expect(percentile(5, [1, 2, 5, 5, 9])).toBe(60);
    expect(percentile(5, [1, 2, 5, 5, 9], false)).toBe(40);
    expect(percentile(10, [])).toBe(0);
    expect(suggestedMinMinutes([3000, 100])).toBe(900);
    expect(suggestedMinMinutes([400])).toBe(270);
  });
  it("percentis e nota só contra o mesmo grupo posicional, com a minutagem mínima", () => {
    const rows = base();
    const min = suggestedMinMinutes(rows.map((r) => r.minutes));
    const st = computeDatasetStats(rows, min);
    expect(st).toHaveLength(rows.length);
    for (const [i, s] of st.entries()) {
      for (const v of Object.values(s.pct)) expect(v).toBeGreaterThanOrEqual(0), expect(v).toBeLessThanOrEqual(100);
      const radar = POSITION_PROFILE[rows[i].posGroup as keyof typeof POSITION_PROFILE].radar.map((k) => s.pct[k]).filter(Number.isFinite);
      if (radar.length >= 3) expect(s.score).toBe(Math.round(radar.reduce((a, b) => a + b, 0) / radar.length));
    }
    // Mudar um atleta de outro grupo não mexe nos percentis deste grupo.
    const g0 = rows.map((r, i) => (r.posGroup === rows[0].posGroup ? i : -1)).filter((i) => i >= 0);
    const outro = rows.findIndex((r) => r.posGroup !== rows[0].posGroup);
    const mexido = rows.map((r, i) => (i === outro ? { ...r, metrics: Object.fromEntries(Object.keys(r.metrics).map((k) => [k, 999])) } : r));
    const st2 = computeDatasetStats(mexido, min);
    for (const i of g0) expect(st2[i]).toEqual(st[i]);
  });
  it("trava de isolamento da migration 019 usa o mesmo identificador do clube que o código", () => {
    const sql = readFileSync(path.join(__dirname, "../db/migrations/019_scouting_isolamento.sql"), "utf8");
    expect(sql).toContain(`'${CLUBE_ID}'`);
  });
});

const REF = path.resolve(__dirname, "../../athraven-platform/src/products/scouting");
describe.skipIf(!existsSync(path.join(REF, "stats.ts")))("mesmo resultado da referência (Athraven)", () => {
  it("percentis, nota, ranking por perfil tático, ranking da liga e distância de perfil", async () => {
    const ref = await import(/* @vite-ignore */ path.join(REF, "stats.ts"));
    const refTat = await import(/* @vite-ignore */ path.join(REF, "tactical-profiles.ts"));
    for (const seed of [7, 21, 99]) {
      const rows = base(140, seed);
      const min = suggestedMinMinutes(rows.map((r) => r.minutes));
      expect(ref.suggestedMinMinutes(rows.map((r) => r.minutes))).toBe(min);
      const nosso = computeDatasetStats(rows, min);
      expect(ref.computeDatasetStats(rows, min)).toEqual(nosso);
      for (const g of POS_GROUP_KEYS) {
        const grupo = rows.filter((r) => r.posGroup === g);
        for (const perfil of TACTICAL_PROFILES[g]) {
          const refPerfil = refTat.TACTICAL_PROFILES[g].find((p: { label: string }) => p.label === perfil.label);
          expect(refTat.rankTacticalProfile(grupo, refPerfil, min)).toEqual(rankTacticalProfile(grupo, perfil, min));
        }
      }
      const comNota = rows.map((r, i) => ({ ...r, score: nosso[i].score, pct: nosso[i].pct }));
      expect(ref.leagueProfileRanks(comNota, min)).toEqual(leagueProfileRanks(comNota, min));
      const keys = POSITION_PROFILE.ST.radar;
      expect(ref.profileDistance(nosso[0].pct, nosso[7].pct, keys)).toEqual(profileDistance(nosso[0].pct, nosso[7].pct, keys));
    }
  });
});
