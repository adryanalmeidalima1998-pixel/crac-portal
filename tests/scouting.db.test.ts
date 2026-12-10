/**
 * Etapa 11 com banco real (TEST_DATABASE_URL): isolamento dos registros privados do Scouting.
 * Só o identificador do CRAC entra em listas, Times Shadow, carteira, pareceres e CIG; ligas podem ser do CRAC
 * ou compartilhadas. Um registro com o identificador de outro cliente (como os da Royal) é recusado pelo banco.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CLUBE_ID } from "@/scouting/context";

const URL = process.env.TEST_DATABASE_URL;
if (URL) process.env.DATABASE_URL = URL;
const OUTRO = "11111111-2222-3333-4444-555555555555"; // outro cliente (fictício)

describe.skipIf(!URL)("isolamento do scouting no banco", () => {
  let db: typeof import("@/server/db");
  let q: typeof import("@/scouting/queries");
  const suf = randomUUID().slice(0, 8);
  beforeAll(async () => {
    if (/neon\.tech|vercel/.test(URL!)) throw new Error("TEST_DATABASE_URL parece produção.");
    db = await import("@/server/db");
    q = await import("@/scouting/queries");
  });
  afterAll(async () => { await db?.encerrarPool(); });

  it("recusa registros privados de outro cliente e aceita os do CRAC", async () => {
    const ins = (t: string, tenant: string) => {
      if (t === "watch") return db.query("INSERT INTO scout_watch (tenant_id, player_key, name) VALUES ($1,$2,'Atleta teste (fictício)')", [tenant, `k-${suf}-${tenant.slice(0, 4)}`]);
      if (t === "report") return db.query("INSERT INTO scout_reports (tenant_id, player_key, player_name, decision) VALUES ($1,$2,'Atleta teste (fictício)','acompanharia')", [tenant, `k-${suf}`]);
      if (t === "colecao") return db.query("INSERT INTO scout_collections (tenant_id, kind, name) VALUES ($1,'lista',$2)", [tenant, `Lista ${suf}`]);
      return db.query("INSERT INTO cig_records (tenant_id, kind, data) VALUES ($1,'reports',$2)", [tenant, JSON.stringify({ atleta: `Teste ${suf}` })]);
    };
    for (const t of ["watch", "report", "colecao", "cig"]) {
      await expect(ins(t, OUTRO)).rejects.toThrow(/so_crac/);
      await expect(ins(t, CLUBE_ID)).resolves.toBeDefined();
    }
    await expect(db.query("INSERT INTO scout_leagues (tenant_id, slug, name, country, region) VALUES ($1,$2,'Liga privada de outro cliente','Brasil','América do Sul')", [OUTRO, `outra-${suf}`]))
      .rejects.toThrow(/crac_ou_compartilhada/);
  });

  it("as consultas mostram as ligas do CRAC e as compartilhadas, e só a carteira do CRAC", async () => {
    const crac = (await db.one<{ id: string }>("INSERT INTO scout_leagues (tenant_id, slug, name, country, region) VALUES ($1,$2,'Liga do CRAC (teste)','Brasil','América do Sul') RETURNING id", [CLUBE_ID, `crac-${suf}`]))!.id;
    const comp = (await db.one<{ id: string }>("INSERT INTO scout_leagues (tenant_id, slug, name, country, region) VALUES (NULL,$1,'Liga compartilhada (teste)','Brasil','América do Sul') RETURNING id", [`comp-${suf}`]))!.id;
    for (const l of [crac, comp]) await db.query("INSERT INTO scout_datasets (league_id, season, row_count, min_minutes, files) VALUES ($1,'2026',0,0,'[]')", [l]);
    const ds = await q.listDatasets(CLUBE_ID);
    expect(ds.some((d) => d.leagueId === crac)).toBe(true);
    expect(ds.some((d) => d.leagueId === comp)).toBe(true);
    expect((await q.listScoutLeagues(CLUBE_ID)).every((l) => l.tenantId === null || l.tenantId === CLUBE_ID)).toBe(true);
    expect((await q.listWatch(CLUBE_ID)).every((w) => w.tenantId === CLUBE_ID)).toBe(true);
    expect(await q.listWatch(OUTRO)).toEqual([]);
  });
});
