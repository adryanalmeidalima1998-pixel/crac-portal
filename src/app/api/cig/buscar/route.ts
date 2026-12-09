import { fail, json, q, requireCig, sql } from "@/cig/rel/server";

export const dynamic = "force-dynamic";

/** Busca atletas por nome na base de scouting do ambiente (para preencher o relatório). */
export async function GET(request: Request) {
  try {
    const ctx = await requireCig(request);
    const term = String(new URL(request.url).searchParams.get("q") ?? "").trim().slice(0, 60);
    if (term.length < 2) return json({ jogadores: [] });
    const like = `%${term.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
    const rows = await q<{ name: string; team: string; positions: string; age: number | null; minutes: number | null; league: string }>(
      ctx.tenant.id,
      sql`SELECT DISTINCT ON (lower(p.name), lower(p.team)) p.name, p.team, p.positions, p.age, p.minutes, l.name AS league
        FROM scout_players p JOIN scout_datasets d ON d.id = p.dataset_id JOIN scout_leagues l ON l.id = d.league_id
        WHERE p.name ILIKE ${like}
        ORDER BY lower(p.name), lower(p.team), p.minutes DESC NULLS LAST
        LIMIT 40`,
    );
    return json({
      jogadores: rows.map((r) => ({ nome: r.name, idade: r.age, posicao: r.positions ?? "", clube: r.team ?? "", minutos: r.minutes, fonte: r.league })),
    });
  } catch (e) {
    return fail(e);
  }
}
