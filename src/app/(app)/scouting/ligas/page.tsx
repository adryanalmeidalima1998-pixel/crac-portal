import Link from "next/link";
import { canImportScouting, listDatasets, listScoutLeagues, scoutContext } from "@/scouting/queries";
import { LeagueMap } from "@/scouting/pages/league-map";
import type { LeagueMapEntry } from "@/scouting/league-map-data";
import { PageHead } from "@/scouting/ui";

export default async function LigasPage() {
  const ctx = await scoutContext();
  const canImport = canImportScouting(ctx.role);
  const [datasets, catalog] = await Promise.all([listDatasets(ctx.tenant.id), canImport ? listScoutLeagues(ctx.tenant.id) : []]);
  const leagues = new Map<string, LeagueMapEntry>();
  for (const d of datasets) {
    const entry: LeagueMapEntry = leagues.get(d.slug) ?? {
      id: d.leagueId, slug: d.slug, name: d.name, country: d.country, region: d.region, kind: d.kind, seasons: [],
    };
    entry.seasons.push({ season: d.season, rows: d.rowCount, privateBase: !!d.tenantId, updated: d.updatedAt.toISOString() });
    leagues.set(d.slug, entry);
  }

  const entries = [...leagues.values()];
  for (const entry of entries) entry.seasons.sort((a, b) => b.season.localeCompare(a.season));
  const identity = (l: { name: string; country: string; kind: string }) => JSON.stringify([l.name, l.country, l.kind]);
  const loaded = new Set(entries.map(identity));
  const pending = new Map<string, typeof catalog[number]>();
  for (const league of catalog) {
    const key = identity(league);
    if (loaded.has(key) || (pending.has(key) && !league.tenantId)) continue;
    pending.set(key, league);
  }
  for (const l of pending.values()) entries.push({ id: l.id, name: l.name, country: l.country, region: l.region, kind: l.kind, seasons: [] });
  return (
    <>
      <PageHead eyebrow="Base de dados" title="Ligas e rankings" sub="Explore a cobertura por país e abra o ranking de cada competição.">
        {canImport && <Link className="btn" href="/scouting/importacoes">Importar planilha</Link>}
      </PageHead>
      <LeagueMap entries={entries} />
    </>
  );
}
