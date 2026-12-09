import Link from "next/link";
import { playersByIds, scoutContext, searchPlayers, similarPlayers } from "@/scouting/queries";
import { ComparisonMetrics, COMPARISON_COLORS } from "@/scouting/comparison-metrics";
import { PrintButton } from "@/scouting/client";
import { Empty, PageHead, ScoreBadge, contract, money, groupShort } from "@/scouting/ui";

import { CompareVisual, CompareSimilar, CompareVerdict, compareTabs, compareHref, type CompareTab } from "@/scouting/compare-report";
import { METRIC_GROUPS } from "@/scouting/metrics";
import "./compare.css";

export default async function CompararPage({ searchParams }: { searchParams: Promise<{ ids?: string; q?: string; aba?: string; grupo?: string }> }) {
  const ctx = await scoutContext();
  const sp = await searchParams;
  const ids = (typeof sp.ids === "string" ? sp.ids : "").split(",").filter(Boolean).slice(0, 3);
  const players = await playersByIds(ctx.tenant.id, ids);
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 100) : "";
  const found = q && q.length >= 2 && players.length < 3 ? (await searchPlayers(ctx.tenant.id, { q, eligibleOnly: false }, 12)).rows.filter((p) => !players.some((chosen) => chosen.id === p.id)) : [];
  const tab: CompareTab = sp.aba && Object.hasOwn(compareTabs, sp.aba) ? sp.aba as CompareTab : "perfil";
  const metricGroups = METRIC_GROUPS.filter(g => g.metrics.some(m => players.some(p => Number.isFinite(p.metrics[m.key]))));
  const metricGroup = metricGroups.find(g => g.id === sp.grupo)?.id;
  const candidates = tab === "semelhantes" && players.length > 1 ? await Promise.all(players.map(async (p) =>
    (await similarPlayers(ctx.tenant.id,p,8)).filter(s => !players.some(selected => selected.playerKey === s.playerKey)).slice(0,5)
  )) : [];

  return (
    <div className="compare-workspace">
      <PageHead eyebrow="Base de dados" title="Comparar atletas" sub="Compare até três atletas e identifique o que vale aprofundar no vídeo.">
        {players.length > 1 && <PrintButton label="PDF desta aba" />}
      </PageHead>

      {players.length < 3 && (
        <form className="sc-filters no-print" method="get">
          <input type="hidden" name="aba" value={tab} />
          <input type="hidden" name="grupo" value={sp.grupo ?? ""} />
          <input type="hidden" name="ids" value={players.map((p) => p.id).join(",")} />
          <label className="sc-f-q">Adicionar atleta<input name="q" defaultValue={q ?? ""} placeholder="Nome ou clube" /></label>
          <button className="btn btn-dark" type="submit">Procurar</button>
        </form>
      )}
      {found.length > 0 && (
        <div className="card no-print" style={{ marginBottom: 16 }}>
          <ul className="sc-list">
            {found.map((f) => (
              <li key={f.id} className="sc-sim">
                <span><b>{f.name}</b><small>{f.team} · {f.league} {f.season} · {f.minutes}&apos;</small></span>
                <Link className="btn btn-ghost" href={compareHref([...players,f],tab,sp.grupo)}>Adicionar</Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      {q.length >= 2 && players.length < 3 && !found.length && <Empty title="Nenhum outro atleta encontrado" />}

      {!players.length ? <Empty title="Escolha os atletas">Use a busca acima ou o botão “Comparar” na ficha de um atleta.</Empty> : (
        <>
          <div className="sc-compare-cards">
            {players.map((p, i) => (
              <div key={p.id} className="card sc-compare-card" style={{ borderTop: `4px solid ${COMPARISON_COLORS[i]}` }}>
                <div className="sc-eyebrow">{p.league} {p.season}</div>
                <Link href={`/scouting/atleta/${p.id}`}><h3>{p.name}</h3></Link>
                <p className="small muted" style={{ margin: "2px 0 8px" }}>{p.team}{p.age!=null && ` · ${p.age} anos`}</p>
                <div className="compare-positions"><strong>{groupShort(p.posGroup)}</strong>{p.positions.split(/[,;/]+/).map(code=>code.trim()).filter(Boolean).map((code,i)=><span key={code+i}>{code}</span>)}</div>
                <div className="sc-compare-facts">
                  <span>{p.minutes}&apos; em {p.matches} jogos</span><span>Contrato {contract(p.contractEnd)}</span><span>{money(p.marketValue)}</span>
                </div>
                <div className="sc-compare-foot"><span className="small">Nota da função <ScoreBadge value={p.score} /></span><Link className="small no-print" href={compareHref(players.filter(other=>other.id!==p.id),tab,sp.grupo)}>Remover</Link></div>
              </div>
            ))}
          </div>

          {players.length > 1 ? <>
            <nav className="compare-tabs no-print" aria-label="Análise comparativa">
              {Object.entries(compareTabs).map(([key,label])=><Link key={key} aria-current={tab===key?"page":undefined} href={compareHref(players,key as CompareTab)}>{label}</Link>)}
            </nav>
            <p className="compare-benchmark">P80 indica desempenho relativo acima de aproximadamente 80% do grupo de referência. A referência de cada atleta é a sua liga, temporada e função, indicadas acima.</p>
            {tab==="perfil"&&<CompareVisual players={players} group={sp.grupo}/>}
            {tab==="metricas"&&<section className="card"><h2>Valores e percentis</h2><div className="compare-lenses no-print" aria-label="Filtrar métricas">
              <Link href={compareHref(players,"metricas")} aria-current={!metricGroup?"page":undefined}>Todas</Link>
              {metricGroups.map(g=><Link key={g.id} href={compareHref(players,"metricas",g.id)} aria-current={metricGroup===g.id?"page":undefined}>{g.label}</Link>)}
            </div><ComparisonMetrics players={players} showRadar={false} metricGroup={metricGroup}/></section>}
            {tab==="semelhantes"&&<CompareSimilar players={players} candidates={candidates}/>}
            {tab==="parecer"&&<CompareVerdict players={players}/>}
          </> : <Empty title="Adicione mais um atleta">Busque o nome ou clube para colocar os perfis lado a lado.</Empty>}
        </>
      )}
    </div>
  );
}
