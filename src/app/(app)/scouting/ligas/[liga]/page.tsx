import { Acervo } from "@/components/acervo";
import Link from "next/link";
import { notFound } from "next/navigation";
import { canImportScouting, datasetPlayers, listDatasets, scoutContext } from "@/scouting/queries";
import { POSITION_PROFILE, fmtMetric, metricOf } from "@/scouting/metrics";
import { attemptsOk, leagueProfileRanks } from "@/scouting/stats";
import { POS_GROUPS, POS_GROUP_KEYS, isPosGroup } from "@/scouting/wyscout";
import { AutoSelect } from "@/scouting/client";
import { MetricOptions } from "@/scouting/metric-options";
import { Empty, PageHead, PctBar, PlayerLink, ScoreBadge, contract, money } from "@/scouting/ui";

type SP = Promise<{ temporada?: string; grupo?: string; metrica?: string; minutos?: string; idade_max?: string; clube?: string; pagina?: string }>;

export default async function LigaPage({ params, searchParams }: { params: Promise<{ liga: string }>; searchParams: SP }) {
  const ctx = await scoutContext();
  const { liga } = await params;
  const sp = await searchParams;
  const all = (await listDatasets(ctx.tenant.id)).filter((d) => d.slug === liga);
  if (!all.length) notFound();
  const ds = all.find((d) => d.season === sp.temporada) ?? all[0];
  const players = await datasetPlayers(ctx.tenant.id, ds.id);
  const counts = Object.fromEntries(POS_GROUP_KEYS.map((g) => [g, players.filter((p) => p.posGroup === g).length]));
  const group = isPosGroup(sp.grupo) ? sp.grupo : null;
  const metricKey = !group || sp.metrica === "" ? "" : sp.metrica && metricOf(sp.metrica) ? sp.metrica : POSITION_PROFILE[group].ranking;
  const metric = metricKey ? metricOf(metricKey) : null;
  const minMinutes = Number.isFinite(Number(sp.minutos)) && sp.minutos !== undefined && sp.minutos !== "" ? Math.max(0, Number(sp.minutos)) : ds.minMinutes;
  const ageMax = Number(sp.idade_max) > 0 ? Number(sp.idade_max) : null;

  const clubs = [...new Set(players.map((p) => p.team))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const club = typeof sp.clube === "string" && clubs.includes(sp.clube) ? sp.clube : "";
  const pool = players.filter((p) => (!group || p.posGroup === group) && (!club || p.team === club) && p.minutes >= minMinutes && (!ageMax || (p.age ?? 99) <= ageMax));
  const ranked = metric
    ? pool.filter((p) => Number.isFinite(p.metrics[metric.key]) && attemptsOk(metric, p.metrics))
        .sort((a, b) => (metric.higherIsBetter ? b.metrics[metric.key] - a.metrics[metric.key] : a.metrics[metric.key] - b.metrics[metric.key]) || b.minutes - a.minutes)
    : pool.filter((p) => p.score !== null).sort((a, b) => (b.score ?? 0) - (a.score ?? 0) || b.minutes - a.minutes);
  const excluded = metric ? pool.length - ranked.length : 0;
  const pages = Math.max(1, Math.ceil(ranked.length / 100));
  const requested = Number(sp.pagina);
  const page = Number.isSafeInteger(requested) ? Math.max(1, Math.min(pages, requested)) : 1;
  const offset = (page - 1) * 100;
  const radar = group ? POSITION_PROFILE[group].radar : [];
  const generalRanks = leagueProfileRanks(players, ds.minMinutes);
  const leagueQuery = `?temporada=${encodeURIComponent(ds.season)}${club ? `&clube=${encodeURIComponent(club)}` : ""}`;
  const pageHref = (n: number) => {
    const params = new URLSearchParams({ temporada: ds.season, minutos: String(minMinutes), pagina: String(n) });
    if (group) { params.set("grupo", group); params.set("metrica", metricKey); }
    if (club) params.set("clube", club);
    if (ageMax) params.set("idade_max", String(ageMax));
    return `?${params}`;
  };
  return (
    <>
      <PageHead eyebrow={`${ds.country} · Temporada ${ds.season}`} title={ds.name} sub={`${ds.rowCount} atletas na base. Minutagem mínima sugerida: ${ds.minMinutes}' (30% da maior minutagem da liga, arredondada, com piso de 270 minutos).`}>
        {canImportScouting(ctx.role) && <Link className="btn" href={`/scouting/importacoes?liga=${ds.leagueId}`}>Importar planilha</Link>}
        <Link className="btn btn-ghost" href="/scouting/ligas">Todas as ligas</Link>
      </PageHead>

      {all.length > 1 && (
        <div className="tabs" style={{ marginBottom: 12 }}>
          {all.map((d) => <Link key={d.id} href={`?temporada=${encodeURIComponent(d.season)}`} aria-current={d.id === ds.id ? "page" : undefined}>{d.season}</Link>)}
        </div>
      )}
      <div className="sc-group-tabs">
        <Link href={leagueQuery} aria-current={!group ? "page" : undefined}>Geral da liga <span>{generalRanks.size}</span></Link>
        {POS_GROUP_KEYS.filter((g) => counts[g] > 0).map((g) => (
          <Link key={g} href={`${leagueQuery}&grupo=${g}`} aria-current={g === group ? "page" : undefined}>
            {POS_GROUPS[g].label} <span>{counts[g]}</span>
          </Link>
        ))}
      </div>

      {!group && <p className="small muted">A nota usa os percentis da função. O percentil geral compara essa nota com as dos atletas elegíveis da mesma temporada, em todas as posições, e permanece fixo ao filtrar por clube ou idade.</p>}
      <form className="sc-filters" method="get">
        <input type="hidden" name="temporada" value={ds.season} />
        {group && <input type="hidden" name="grupo" value={group} />}
        <label>Clube<select name="clube" defaultValue={club}><option value="">Todos</option>{clubs.map((team) => <option key={team}>{team}</option>)}</select></label>
        {group && <label>Ordenar por<AutoSelect name="metrica" defaultValue={metricKey}><MetricOptions /></AutoSelect></label>}
        <label>Minutos mínimos<input name="minutos" type="number" min={0} defaultValue={minMinutes} /></label>
        <label>Idade máxima<input name="idade_max" type="number" min={15} max={45} defaultValue={ageMax ?? ""} placeholder="Todas" /></label>
        <button className="btn btn-dark" type="submit">Aplicar</button>
      </form>

      {!ranked.length ? <Empty title="Nenhum atleta nesse recorte">Baixe a minutagem mínima ou troque a métrica.</Empty> : (
        <div className="card table-wrap sc-table">
          <Acervo matriz><table>
            <thead>
              <tr>
                <th>{group ? "#" : "Pos. na liga"}</th><th>Atleta</th><th className="num">Idade</th><th className="num">Min</th>
                {metric && <th className="num">{metric.label}</th>}
                {metric && <th>Percentil</th>}
                {radar.slice(0, 3).filter((k) => k !== metricKey).map((k) => <th key={k} className="num hide-sm">{metricOf(k)?.short}</th>)}
                <th className="num hide-sm">Contrato</th><th className="num hide-sm">Valor</th><th className="num">Nota</th>{!group && <th>Percentil geral</th>}<th className="no-print" />
              </tr>
            </thead>
            <tbody>
              {ranked.slice(offset, offset + 100).map((p, i) => (
                <tr key={p.id}>
                  <td className="sc-rank">{group ? offset + i + 1 : generalRanks.get(p.id)?.rank ?? "–"}</td>
                  <td><PlayerLink id={p.id} name={p.name} sub={`${p.team} · ${p.positions}`} />{p.archetype && <span className="sc-arch">{p.archetype}</span>}</td>
                  <td className="num">{p.age ?? "-"}</td>
                  <td className="num">{p.minutes.toLocaleString("pt-BR")}</td>
                  {metric && <td className="num"><b>{fmtMetric(metric, p.metrics[metric.key])}</b></td>}
                  {metric && <td><PctBar value={p.pct[metric.key]} /></td>}
                  {radar.slice(0, 3).filter((k) => k !== metricKey).map((k) => <td key={k} className="num hide-sm">{fmtMetric(metricOf(k), p.metrics[k])}</td>)}
                  <td className="num hide-sm">{contract(p.contractEnd)}</td>
                  <td className="num hide-sm">{money(p.marketValue)}</td>
                  <td className="num"><ScoreBadge value={p.score} /></td>
                  {!group && <td><PctBar value={generalRanks.get(p.id)?.pct} benchmark="da nota de perfil na liga" /></td>}
                  <td className="no-print"><Link className="small" href={`/scouting/atleta/${p.id}#comparacao`}>Comparar</Link></td>
                </tr>
              ))}
            </tbody>
          </table></Acervo>
          <p className="small muted" style={{ margin: "10px 4px 0" }}>
            {ranked.length > 100 ? `${offset + 1}–${Math.min(offset + 100, ranked.length)} de ${ranked.length} atletas. ` : `${ranked.length} atletas. `}
            {metric?.attempts ? `Eficiência só conta com pelo menos ${metric.attempts.min} ${metric.attempts.label}${excluded ? ` (${excluded} ficaram de fora)` : ""}. ` : ""}
            {group ? `Percentis por métrica contra ${POS_GROUPS[group].label.toLowerCase()} da mesma temporada. ` : ""}<Link href={`/scouting/busca?liga=${ds.id}${group ? `&grupo=${group}` : ""}`}>Abrir na busca avançada</Link>
          </p>
          {pages > 1 && <nav className="toolbar no-print" aria-label="Páginas do ranking" style={{ marginTop: 10 }}>
            {page > 1 && <Link className="btn btn-ghost" href={pageHref(page - 1)}>Anterior</Link>}
            <span className="small">Página {page} de {pages}</span>
            {page < pages && <Link className="btn btn-ghost" href={pageHref(page + 1)}>Próxima</Link>}
          </nav>}
        </div>
      )}
    </>
  );
}
