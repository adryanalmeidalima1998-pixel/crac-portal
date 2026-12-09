import Link from "next/link";
import type { playersByIds, similarPlayers } from "./queries";
import { METRIC_GROUPS, POSITION_PROFILE, metricOf, fmtMetric } from "./metrics";
import { isPosGroup } from "./wyscout";
import { Radar, Empty, groupShort } from "./ui";
import { PercentilePizza } from "./percentile-pizza";
import { COMPARISON_COLORS } from "./comparison-metrics";

export type Compared = Awaited<ReturnType<typeof playersByIds>>[number];
type Similar = Awaited<ReturnType<typeof similarPlayers>>[number];
export const compareTabs = { perfil: "Perfil visual", metricas: "Métricas", semelhantes: "Semelhantes", parecer: "Parecer" } as const;
export type CompareTab = keyof typeof compareTabs;

export function compareHref(players: {id:string}[], tab: CompareTab, group?: string) {
  const query = new URLSearchParams({ ids: players.map(p => p.id).join(","), aba: tab });
  if (group) query.set("grupo", group);
  return "/scouting/comparar?" + query;
}
const axisValue = (p:Compared, key:string) => Number.isFinite(p.pct[key]) ? "P"+p.pct[key] : "—";
function positionKeys(player:Compared) {
  return isPosGroup(player.posGroup) ? POSITION_PROFILE[player.posGroup].radar : [];
}

export function CompareVisual({ players, group }: {players:Compared[]; group?:string}) {
  const shared = (key:string) => players.every(p => Number.isFinite(p.pct[key]));
  const groups = METRIC_GROUPS.map(g => ({...g, keys:g.metrics.filter(m => m.type !== "total" && shared(m.key)).map(m => m.key)}))
    .filter(g => g.keys.length >= 3 && (g.id !== "goleiros" || players.every(p => p.posGroup === "GK")));
  const focus = groups.find(g => g.id === group);
  const sameFunction = players.every(p => p.posGroup === players[0].posGroup);
  const preferred = positionKeys(players[0]).filter(shared);
  const fallback = [...new Set([...players.flatMap(positionKeys), ...groups.flatMap(g => g.keys)])].filter(shared);
  const keys = (focus?.keys ?? (sameFunction && preferred.length >= 3 ? preferred : fallback)).slice(0, 8);
  const series = players.map((p,i) => ({ label:p.name, color:COMPARISON_COLORS[i], pct:p.pct }));
  return <div className="scout-compare-layout">
    <section className="card">
      <div className="sc-card-head"><h2>Radar sobreposto</h2><span className="small muted">Escala de percentis · 0 a 100</span></div>
      <div className="compare-lenses no-print" aria-label="Família de métricas">
        <Link href={compareHref(players,"perfil")} aria-current={!focus?"page":undefined}>Visão geral</Link>
        {groups.map(g=><Link key={g.id} href={compareHref(players,"perfil",g.id)} aria-current={focus?.id===g.id?"page":undefined}>{g.label}</Link>)}
      </div>
      <div className="compare-radar"><Radar size={350} keys={keys} series={series}/></div>
      {keys.length>=3&&<div className="sc-legend">{series.map(s=><span key={s.label+s.color}><i style={{background:s.color}}/>{s.label}</span>)}</div>}
    </section>
    <section className="card">
      <h2>Pizza de percentis</h2>
      <p className="small muted">{keys.length>=3?"Todos os atletas usam a mesma sequência de métricas nesta visualização.":"Cada pizza usa as métricas disponíveis para a função do atleta."}</p>
      <div className="compare-pizzas">{players.map((p,i)=>{
        const axes=keys.length>=3?keys:positionKeys(p).filter(k=>Number.isFinite(p.pct[k]));
        return <article key={p.id} style={{borderTopColor:COMPARISON_COLORS[i]}}>
          <h3>{p.name}</h3><small className="muted">{groupShort(p.posGroup)} · {p.league} {p.season}</small>
          <PercentilePizza keys={axes} pct={p.pct}/>
          <dl>{axes.map(k=><div key={k}><dt>{metricOf(k)?.label}</dt><dd>{axisValue(p,k)}</dd></div>)}</dl>
        </article>;
      })}</div>
    </section>
  </div>;
}

export function CompareSimilar({ players, candidates }: {players:Compared[]; candidates:Similar[][]}) {
  return <section className="card">
    <h2>Alternativas para observar</h2>
    <p className="small muted">A similaridade usa os percentis das métricas da função. Cada atleta é avaliado no seu próprio campeonato e temporada.</p>
    <div className="compare-columns">{players.map((p,i)=><article className="compare-analysis" key={p.id}>
      <h3>{p.name}</h3><small className="muted">{groupShort(p.posGroup)}</small>
      {candidates[i].length ? <ul className="sc-list">{candidates[i].map(s=>{
        const next=players.length<3?[...players,s]:players.map(player=>player.id===p.id?s:player);
        return <li key={s.id} className="compare-candidate">
          <div><Link href={`/scouting/atleta/${s.id}`}>{s.name}</Link><small>{s.team} · {s.league} {s.season} · {s.minutes.toLocaleString("pt-BR")} min</small></div>
          <strong title="Similaridade do perfil">{Math.round(s.sim)}%</strong>
          <Link className="btn btn-ghost no-print" href={compareHref(next,"perfil")}>{players.length<3?"Adicionar":"Comparar no lugar"}</Link>
        </li>;
      })}</ul>:<p className="small muted">Sem alternativas com amostra suficiente para esta função.</p>}
    </article>)}</div>
  </section>;
}

export function CompareVerdict({players}:{players:Compared[]}) {
  return <section className="card">
    <h2>Parecer preliminar</h2>
    <p className="small muted">Leitura estatística para orientar a próxima observação. Considere o nível da competição, os minutos e a função desejada.</p>
    <div className="compare-columns">{players.map(p=>{
      const keyset=positionKeys(p);
      const eligible=keyset.filter(key=>Number.isFinite(p.pct[key]));
      const ranked=[...eligible].sort((a,b)=>p.pct[b]-p.pct[a]);
      const strengths=ranked.filter(k=>p.pct[k]>=75).slice(0,3);
      const checks=[...ranked].reverse().filter(k=>p.pct[k]<50).slice(0,2);
      return <article className="compare-analysis" key={p.id}>
        <h3>{p.name}</h3><small className="muted">{groupShort(p.posGroup)} · {p.minutes.toLocaleString("pt-BR")} min · {eligible.length}/{keyset.length} métricas da função com percentil</small>
        {!eligible.length ? <Empty title="Base insuficiente">Revise a amostra e a posição antes de tirar conclusões.</Empty> : <>
          <h4>Destaques no recorte</h4>
          {strengths.length?<ul>{strengths.map(k=><li key={k}>{metricOf(k)?.label} · <b>{axisValue(p,k)}</b></li>)}</ul>:<p>Nenhuma métrica da função chegou ao P75 neste recorte.</p>}
          <h4>O que conferir no vídeo</h4>
          {checks.length?<ul>{checks.map(k=><li key={k}>{metricOf(k)?.label} · <b>{axisValue(p,k)}</b> · {fmtMetric(metricOf(k),p.metrics[k])}</li>)}</ul>:<p>Verifique como o jogador executa a função no modelo de jogo do clube.</p>}
        </>}
        <Link href={compareHref(players,"semelhantes")}>Consultar alternativas ›</Link>
      </article>;
    })}</div>
  </section>;
}
