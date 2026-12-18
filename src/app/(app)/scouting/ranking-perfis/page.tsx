import { Acervo } from "@/components/acervo";
import Link from "next/link";
import { datasetPlayers, listDatasets, scoutContext } from "@/scouting/queries";
import { TACTICAL_PROFILES, rankTacticalProfile } from "@/scouting/tactical-profiles";
import { normHeader, POS_GROUPS, POS_GROUP_KEYS, isPosGroup } from "@/scouting/wyscout";
import { metricOf } from "@/scouting/metrics";
import { Empty, PageHead, PctBar, PlayerLink } from "@/scouting/ui";

export default async function RankingPerfis({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { tenant } = await scoutContext();
  const sp = await searchParams;
  const value = (k: string) => typeof sp[k] === "string" ? sp[k] : "";
  const datasets = await listDatasets(tenant.id);
  const dataset = datasets.find((d) => d.id === value("liga")) ?? datasets[0];
  const chosenGroup = value("grupo");
  const group = isPosGroup(chosenGroup) ? chosenGroup : "ST";
  const profiles = TACTICAL_PROFILES[group];
  const profile = profiles.find((p) => p.label === value("perfil")) ?? profiles[0];
  const number = (key: string, fallback: number) => {
    const raw = value(key);
    return raw !== "" && Number.isFinite(Number(raw)) && Number(raw) >= 0 ? Number(raw) : fallback;
  };
  const min = number("minutos", dataset?.minMinutes ?? 0);
  const ageMax = number("idade", 0);
  const key = normHeader(value("q").slice(0, 100));
  const players = dataset ? await datasetPlayers(tenant.id, dataset.id, group) : [];
  const ranked = rankTacticalProfile(players, profile, min);
  const rows = ranked.rows.filter((p) =>
    (!ageMax || (p.age !== null && p.age <= ageMax)) && (!key || normHeader(`${p.name} ${p.team}`).includes(key)),
  );
  const totalPages = Math.max(1, Math.ceil(rows.length / 100));
  const page = Math.max(1, Math.min(Math.trunc(number("pagina", 1)), totalPages));
  const href = (n: number) => `?${new URLSearchParams({ liga: dataset?.id ?? "", grupo: group, perfil: profile.label,
    minutos: String(min), idade: value("idade"), q: value("q"), pagina: String(n) })}`;
  return (
    <>
      <PageHead eyebrow="Base de dados" title="Ranking por perfil"
        sub="Perfis avaliados dentro da mesma competição, temporada e função." />
      {!dataset ? <Empty title="Nenhuma competição carregada"><Link href="/scouting/ligas">Ver ligas</Link></Empty> : <>
        <nav className="sc-group-tabs" aria-label="Função">
          {POS_GROUP_KEYS.map((g) => <Link key={g} href={`?liga=${dataset.id}&grupo=${g}`} aria-current={group === g ? "page" : undefined}>{POS_GROUPS[g].label}</Link>)}
        </nav>
        <form method="get" action="/scouting/ranking-perfis" className="sc-filters">
          <input type="hidden" name="grupo" value={group} />
          <label>Competição<select name="liga" defaultValue={dataset.id}>{datasets.map((d) => <option key={d.id} value={d.id}>{d.name} · {d.season}</option>)}</select></label>
          <label>Perfil<select name="perfil" defaultValue={profile.label}>{profiles.map((p) => <option key={p.label}>{p.label}</option>)}</select></label>
          <label>Minutos mín.<input name="minutos" type="number" min={0} placeholder={String(dataset.minMinutes)} defaultValue={value("minutos")} /></label>
          <label>Idade máx.<input name="idade" type="number" min={14} max={60} defaultValue={value("idade")} /></label>
          <label>Nome ou clube<input name="q" maxLength={100} defaultValue={value("q").slice(0, 100)} /></label>
          <button className="btn" type="submit">Aplicar</button>
        </form>
        <section className="card" style={{ marginBottom: 12 }}>
          <h2>{POS_GROUPS[group].label} · {profile.label}</h2>
          <p>{profile.description}</p>
          <p className="small muted">{ranked.cohort} atletas na referência · {ranked.rows.length} classificados. A nota exige pelo menos 60% do peso total e metade do peso do bloco principal. Os filtros de nome, clube e idade preservam o percentil.</p>
          <details><summary>Como a nota é calculada</summary>
            <p className="small muted">A nota combina os percentis das métricas válidas. Cada bloco divide seu peso igualmente entre as métricas.</p>
            <ul>{profile.dimensions.map((dimension, index) => (
              <li key={dimension.label}><strong>{dimension.label} · {dimension.weight}%{index === 0 ? " · bloco principal" : ""}</strong>
                <ul>{dimension.keys.map((key) => <li key={key}>{metricOf(key)?.label ?? key}</li>)}</ul>
              </li>
            ))}</ul>
          </details>
        </section>
        {rows.length ? <section className="card table-wrap sc-table">
          <Acervo matriz><table>
            <thead><tr><th>Posição</th><th>Atleta</th><th>Idade</th><th>Min</th><th>Nota do perfil</th><th>Percentil</th><th>Cobertura</th><th /></tr></thead>
            <tbody>{rows.slice((page - 1) * 100, page * 100).map((p) => <tr key={p.id}>
              <td>{p.rank}º</td><td><PlayerLink id={p.id} name={p.name} sub={`${p.team} · ${p.positions}`} /></td>
              <td>{p.age ?? "–"}</td><td>{p.minutes}</td><td><b>{p.profileScore.toLocaleString("pt-BR", { minimumFractionDigits: 1 })}</b></td>
              <td><PctBar value={p.percentile} benchmark="da nota neste perfil e competição" /></td>
              <td>{Math.round(p.coverage * 100)}%</td>
              <td><Link href={`/scouting/atleta/${p.id}#comparacao`}>Comparar</Link></td>
            </tr>)}</tbody>
          </table></Acervo>
          {totalPages > 1 && <nav className="toolbar" aria-label="Páginas do ranking" style={{ marginTop: 10 }}>
            {page > 1 && <Link href={href(page - 1)} className="btn btn-ghost">Anterior</Link>}
            <span className="small">Página {page} de {totalPages}</span>
            {page < totalPages && <Link href={href(page + 1)} className="btn btn-ghost">Próxima</Link>}
          </nav>}
        </section> : <Empty title="Sem atletas elegíveis neste recorte">Ajuste os filtros ou selecione outra competição, função ou perfil.</Empty>}
      </>}
    </>
  );
}
