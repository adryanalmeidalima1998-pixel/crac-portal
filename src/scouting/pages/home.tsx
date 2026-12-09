import Link from "next/link";
import { canImportScouting, listDatasets, listReports, listWatch, scoutContext, searchPlayers } from "../queries";
import { POS_GROUPS, POS_GROUP_KEYS } from "../wyscout";
import { DECISION_LABEL, Empty, LIST_LABEL, PageHead, PlayerLink, ScoreBadge } from "../ui";

export async function ScoutHome() {
  const ctx = await scoutContext();
  const t = ctx.tenant.id;
  const [datasets, watch, reports] = await Promise.all([listDatasets(t), listWatch(t), listReports(t)]);
  const totalPlayers = datasets.reduce((a, d) => a + d.rowCount, 0);
  const last = datasets.reduce<Date | null>((a, d) => (!a || d.updatedAt > a ? d.updatedAt : a), null);
  const [tops, young] = datasets.length
    ? await Promise.all([
        Promise.all(POS_GROUP_KEYS.map(async (g) => ({ g, rows: (await searchPlayers(t, { group: g, eligibleOnly: true }, 3)).rows }))),
        searchPlayers(t, { ageMax: 20, eligibleOnly: true }, 6),
      ])
    : [[], { rows: [] }];
  const firstName = ctx.session.user.name.trim().split(/\s+/)[0];

  return (
    <>
      <PageHead
        eyebrow={`${ctx.tenant.displayName} · Scouting`}
        title={firstName ? `Olá, ${firstName}` : "Central de scouting"}
        sub={last ? `Base Wyscout atualizada em ${last.toLocaleDateString("pt-BR")}. Cada atleta é comparado só com quem joga na mesma função, na mesma liga.` : "A base de ligas está pronta para receber a primeira planilha."}
      >
        {canImportScouting(ctx.role) && <Link className="btn" href="/scouting/importacoes">Importar planilhas</Link>}
        <Link className="btn btn-ghost" href="/scouting/busca">Buscar atletas</Link>
        <Link className="btn btn-ghost" href="/scouting/jovens">Jovens Sub-20</Link>
      </PageHead>

      <section className="sc-strip">
        <div><span>Ligas com dados</span><b>{new Set(datasets.map((d) => d.leagueId)).size}</b></div>
        <div><span>Atletas na base</span><b>{totalPlayers.toLocaleString("pt-BR")}</b></div>
        <div><span>Na carteira e alvos</span><b>{watch.length}</b></div>
        <div><span>Pareceres</span><b>{reports.length}</b></div>
      </section>

      {!datasets.length ? (
        <Empty title="Nenhuma liga carregada ainda">Importe uma competição ou uma planilha Sub-20 para consultar os primeiros atletas.</Empty>
      ) : (
        <div className="sc-cols">
          <div className="grid" style={{ gap: 16 }}>
            <section className="card">
              <div className="sc-card-head"><h2>Destaques por posição</h2><Link href="/scouting/ligas" className="small">Ver rankings</Link></div>
              <div className="sc-tops">
                {tops.filter((x) => x.rows.length).map(({ g, rows }) => (
                  <div key={g} className="sc-top">
                    <div className="sc-top-label">{POS_GROUPS[g].label}</div>
                    {rows.map((p, i) => (
                      <div key={p.id} className="sc-top-row">
                        <span className="sc-rank">{i + 1}</span>
                        <PlayerLink id={p.id} name={p.name} sub={`${p.team} · ${p.age ?? "-"} anos · ${p.league}`} />
                        <ScoreBadge value={p.score} />
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            </section>
            <section className="card">
              <div className="sc-card-head"><h2>Jovens em evidência</h2><Link href="/scouting/jovens" className="small">Ver todos</Link></div>
              {young.rows.length === 0 ? <p className="muted small">Nenhum atleta até 20 anos com minutagem suficiente.</p> : (
                <div className="sc-young">
                  {young.rows.map((p) => (
                    <div key={p.id} className="sc-young-card">
                      <PlayerLink id={p.id} name={p.name} sub={`${p.age} anos · ${POS_GROUPS[p.posGroup as keyof typeof POS_GROUPS]?.short ?? "-"} · ${p.team}`} />
                      <ScoreBadge value={p.score} />
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
          <div className="grid" style={{ gap: 16, alignContent: "start" }}>
            <section className="card">
              <div className="sc-card-head"><h2>Ligas na base</h2><Link href="/scouting/ligas" className="small">Todas</Link></div>
              <ul className="sc-list">
                {datasets.slice(0, 8).map((d) => (
                  <li key={d.id}><Link href={`/scouting/ligas/${d.slug}?temporada=${encodeURIComponent(d.season)}`}><b>{d.name}</b><small>{d.country} · {d.season} · {d.rowCount} atletas</small></Link></li>
                ))}
              </ul>
            </section>
            <section className="card">
              <div className="sc-card-head"><h2>Carteira e alvos</h2><Link href="/scouting/carteira" className="small">Abrir</Link></div>
              {watch.length === 0 ? <p className="muted small">Na ficha de qualquer atleta, use “Adicionar à lista”.</p> : (
                <ul className="sc-list">
                  {watch.slice(0, 6).map((w) => <li key={w.id}><span><b>{w.name}</b><small>{w.team ?? "-"} · {LIST_LABEL[w.list]}</small></span></li>)}
                </ul>
              )}
            </section>
            <section className="card">
              <div className="sc-card-head"><h2>Últimos pareceres</h2><Link href="/scouting/pareceres" className="small">Abrir</Link></div>
              {reports.length === 0 ? <p className="muted small">Nenhum parecer ainda.</p> : (
                <ul className="sc-list">
                  {reports.slice(0, 5).map((r) => <li key={r.id}><Link href={`/scouting/pareceres/${r.id}`}><b>{r.playerName}</b><small><span className={`sc-dec sc-dec-${r.decision}`}>{DECISION_LABEL[r.decision]}</span> · {r.createdAt.toLocaleDateString("pt-BR")}</small></Link></li>)}
                </ul>
              )}
            </section>
          </div>
        </div>
      )}
    </>
  );
}
