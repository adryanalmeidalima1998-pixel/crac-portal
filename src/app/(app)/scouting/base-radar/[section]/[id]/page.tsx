import { Acervo } from "@/components/acervo";
import Link from "next/link";
import { hasRoyalWorkspace, watchPlace } from "@/scouting/royal-workspace";
import { notFound, redirect } from "next/navigation";
import type { ReactNode } from "react";
import { scoutContext, listWatch } from "@/scouting/queries";
import { athleteDetail, clubDetail, competitionDetail, matchDetail } from "@/scouting/base-radar/details";
import { follow } from "@/scouting/base-radar/actions";
import { detailHref, href, Results } from "@/scouting/base-radar/explorer";
import type { Row } from "@/scouting/base-radar/data";
import "../radar.css";
import "./details.css";
import { AthleteCharts, RankingBars, ResultsBreakdown, MatchTimeline } from "@/scouting/base-radar/detail-charts";

const targets={atletas:"Atletas",clubes:"Clubes",competicoes:"Competições",partidas:"Partidas"};
const format=(value:Row[string])=>typeof value==="number"?value.toLocaleString("pt-BR"):value??"—";
const date=(value:Row[string])=>typeof value==="string"?value.split("-").reverse().join("/"):"—";
const quality:Record<string,string>={official:"Oficial",estimated:"Estimada",unavailable:"Indisponível"};
const kinds:Record<string,string>={goal:"Gol",own_goal:"Gol contra",penalty_goal:"Gol de pênalti",yellow:"Amarelo",second_yellow:"Segundo amarelo",red:"Vermelho",sub_in:"Entrada",sub_out:"Saída"};
const sum=(rows:Row[],key:string)=>rows.some(r=>r[key]!=null)?rows.reduce((n,r)=>n+Number(r[key]??0),0):null;
const person=(r:Row)=><Link href={detailHref("atletas",r.atleta_id)}>{r.atleta??r.nome??"Atleta"}</Link>;
const club=(r:Row)=><Link href={detailHref("clubes",r.clube_id)}>{r.clube}</Link>;
const competition=(r:Row)=><Link href={detailHref("competicoes",r.cid)}>{r.competicao}</Link>;

type Column=[string,string|((row:Row)=>ReactNode)];
const scorerColumns:Column[]=[["Atleta",person],["Jogos","jogos"],["Titularidades","titular"],["Minutos","minutos"],["Gols","gols"]];
function Table({columns,rows}:{columns:Column[];rows:Row[]|null}){
  if(!rows) return <p className="br-detail-note">Dados ainda indisponíveis.</p>;
  if(!rows.length) return <p className="br-detail-note">Nenhum registro encontrado neste recorte.</p>;
  return <div className="br-table"><Acervo><table><thead><tr>{columns.map(([label])=><th key={label} scope="col">{label}</th>)}</tr></thead>
    <tbody>{rows.map((r,i)=><tr key={i}>{columns.map(([label,cell])=><td key={label}>{typeof cell==="function"?cell(r):format(r[cell])}</td>)}</tr>)}</tbody></table></Acervo></div>;
}
function Panel({title,children,action}:{title:string;children:ReactNode;action?:ReactNode}){
  return <section className="br-panel"><div className="br-panelhead"><h2>{title}</h2>{action}</div>{children}</section>;
}
function KPIs({items}:{items:[string,Row[string]][]}){
  return <dl className="br-detail-kpis">{items.map(([name,value])=><div key={name}><dt>{name}</dt><dd>{format(value)}</dd></div>)}</dl>;
}
function Frame({section,title,context,actions,children}:{section:keyof typeof targets;title:ReactNode;context?:ReactNode;actions?:ReactNode;children:ReactNode}){
  return <div className="br-work br-detail"><header className="br-detail-header"><div>
    <Link href={href(section)}>‹ {targets[section]}</Link><h1>{title}</h1>{context&&<div className="br-detail-note">{context}</div>}
  </div>{actions&&<div className="br-detail-actions">{actions}</div>}</header>{children}</div>;
}
function sourceURL(value:Row[string] | undefined) {
  if(typeof value!=="string") return null;
  try {const url=new URL(value);return ["http:","https:"].includes(url.protocol)?url.href:null;}catch{return null;}
}

export default async function Detail({params,searchParams}:{params:Promise<{section:string;id:string}>;searchParams:Promise<{pagina?:string}>}){
  const ctx=await scoutContext();
  const {section,id}=await params;
  if(!hasRoyalWorkspace(ctx.tenant.slug) || !Object.hasOwn(targets,section) || !/^[1-9]\d{0,17}$/.test(id)) notFound();
  if((section==="clubes"||section==="competicoes")&&Number(id)>2147483647) notFound();
  if(section==="partidas") {
    const data=await matchDetail(id);
    if(!data) notFound();
    const {match:m,lineups,events,documents}=data;
    const url=sourceURL(documents?.[0]?.url);
    const columns:Column[]=[["Nº","numero"],["Atleta",person],["Participação","situacao"],
      ["Minutos",r=>r.minutos==null?"—":format(r.minutos)+(r.qualidade==="estimated"?"*":"")]];
    return <Frame section="partidas" title="Ficha da partida" context={<>{competition(m)} · {date(m.data)}{m.hora&&" · "+String(m.hora).slice(0,5)}{m.local&&" · "+m.local}</>}
      actions={url&&<a className="btn btn-ghost" href={url} target="_blank" rel="noreferrer">Súmula original ↗</a>}>
      <section className="br-panel br-scoreboard">
        <Link href={detailHref("clubes",m.mandante_id)}>{m.mandante}</Link><b>{m.casa??"–"} × {m.fora??"–"}</b><Link href={detailHref("clubes",m.visitante_id)}>{m.visitante}</Link>
        <small>{[m.fase,m.rodada&&"Rodada "+m.rodada,"Minutagem "+(quality[String(m.qualidade)]??"indisponível").toLowerCase()].filter(Boolean).join(" · ")}</small>
      </section>
      <MatchTimeline events={events}/>
      <div className="br-detail-grid">{[[m.mandante,m.mandante_id],[m.visitante,m.visitante_id]].map(([name,clubId])=><Panel key={clubId} title={String(name)}><Table columns={columns} rows={lineups?.filter(r=>r.clube_id===clubId)??null}/></Panel>)}</div>
      {lineups?.some(r=>r.qualidade==="estimated")&&<small>* Minutagem estimada.</small>}
      <Panel title="Eventos da súmula"><Table rows={events} columns={[["Tempo","tempo"],["Minuto","minuto"],["Evento",r=>kinds[String(r.evento)]??r.evento],["Atleta",r=>r.atleta_id?person(r):"—"],["Clube","clube"]]}/></Panel>
    </Frame>;
  }
  if(section==="atletas"){
    const page=Math.min(100000,Math.max(1,Number.parseInt((await searchParams).pagina??"1",10)||1));
    const data=await athleteDetail(id,page);
    if(!data) notFound();
    const {player,seasons,history}=data;
    if(player.merged_into) redirect(detailHref("atletas",player.merged_into));
    const watched=(await listWatch(ctx.tenant.id)).some(row=>row.playerKey==="base-radar:"+id);
    return <Frame section="atletas" title={player.nome??player.apelido??"Atleta"} context={seasons[0]?<>Último clube registrado · {club(seasons[0])} · {date(seasons[0].ultimo_jogo)}</>:"Histórico de súmulas"}
      actions={<><Link className="btn btn-ghost" href={href("comparador",{a:id})}>Comparar atleta</Link>
      {watched?<Link className="btn btn-ghost" href={href("observacao",["owner","admin","staff"].includes(ctx.role)?{editar:id}:{})}>Ver observação</Link>:["owner","admin","staff"].includes(ctx.role)&&<form action={follow}><input type="hidden" name="id" value={id}/><button className="btn">Acompanhar {watchPlace(ctx.tenant.slug)}</button></form>}</>}>
      <KPIs items={[["Jogos",sum(seasons,"jogos")],["Titularidades",sum(seasons,"titular")],["Minutos registrados",sum(seasons,"minutos")],["Gols",sum(seasons,"gols")],["Amarelos",sum(seasons,"amarelos")],["Vermelhos",sum(seasons,"vermelhos")]]}/>
      {history && <AthleteCharts history={history.slice(0,24)}/>}
      <Panel title="Trajetória por temporada e competição"><Table rows={seasons} columns={[
        ["Temporada",r=>r.temporada],["Clube",club],["Competição",competition],["Categoria","categoria"],["Jogos","jogos"],
        ["Titularidades","titular"],["Minutos","minutos"],["Jogos com minutos estimados","estimados"],["Jogos sem minutagem","sem_minutos"],["Gols","gols"] ]}/></Panel>
      <Panel title="Histórico de partidas"><Table rows={history?.slice(0,24)??null} columns={[
        ["Data",r=>date(r.data)],["Partida",r=><Link href={detailHref("partidas",r.id)}>{r.mandante} {r.casa??"–"} × {r.fora??"–"} {r.visitante}</Link>],
        ["Competição",competition],["Participação","situacao"],["Minutos","minutos"],["Minutagem",r=>quality[String(r.qualidade)]??"—"],["Gols","gols"],["Amarelos","amarelos"],["Vermelhos","vermelhos"] ]}/>
        {history&&(page>1||history.length>24)&&<nav className="br-pager" aria-label="Histórico de partidas">{page>1&&<Link href={"?pagina="+(page-1)}>‹ Anterior</Link>}{history.length>24&&<Link href={"?pagina="+(page+1)}>Próxima ›</Link>}</nav>}
      </Panel>
    </Frame>;
  }
  if(section==="competicoes"){
    const data=await competitionDetail(id);
    if(!data) notFound();
    const {competition:c,summary:s,clubs,scorers,minutes,matches}=data;
    return <Frame section="competicoes" title={c.nome} context={[c.categoria,c.temporada,c.federacao].join(" · ")}>
      <KPIs items={[["Partidas registradas",s.jogos],["Clubes",clubs.length],["Gols no placar",s.gols],["Gols por jogo com placar",Number(s.placares)>0?Number((Number(s.gols)/Number(s.placares)).toFixed(2)):null],["Última partida",date(s.ultimo_jogo)]]}/>
      <div className="br-detail-grid"><ResultsBreakdown summary={s}/><RankingBars title="Artilheiros · gols" rows={scorers} metric="gols" label="atleta" linkTo="atletas" idKey="atleta_id"/></div>
      <Panel title="Campanha dos clubes nas súmulas"><Table rows={clubs} columns={[["Clube",club],["UF","uf"],["Jogos","jogos"],["Vitórias","vitorias"],["Empates","empates"],["Derrotas","derrotas"],["Gols pró","gols"],["Gols contra","sofridos"]]}/></Panel>
      <div className="br-detail-grid"><Panel title="Artilharia"><Table rows={scorers} columns={scorerColumns}/></Panel><Panel title="Mais minutos"><Table rows={minutes} columns={scorerColumns}/></Panel></div>
      <Panel title="Partidas recentes" action={<Link href={href("partidas",{competicao:id})}>Todas as partidas ›</Link>}><Results section="partidas" rows={matches}/></Panel>
    </Frame>;
  }
  const data=await clubDetail(id);
  if(!data) notFound();
  const {club:c,counts,competitions,players,matches}=data;
  return <Frame section="clubes" title={c.nome} context={c.uf}
    actions={<Link className="btn btn-ghost" href={href("atletas",{clube_id:id})}>Ver atletas do clube</Link>}>
    <KPIs items={[["Atletas que atuaram",counts.atletas],["Competições",competitions.length],["Partidas registradas",sum(competitions,"jogos")??0]]}/>
    <div className="br-detail-grid"><RankingBars title="Competições com mais jogos" rows={[...competitions].sort((a,b)=>Number(b.jogos)-Number(a.jogos))} metric="jogos" label="competicao" linkTo="competicoes" idKey="cid"/><RankingBars title="Atletas com mais minutos" rows={players} metric="minutos" label="atleta" linkTo="atletas" idKey="atleta_id"/></div>
    <Panel title="Competições disputadas"><Table rows={competitions} columns={[["Competição",competition],["Temporada","temporada"],["Categoria","categoria"],["Partidas","jogos"]]}/></Panel>
    <Panel title="Atletas com mais minutos"><Table rows={players} columns={scorerColumns}/></Panel>
    <Panel title="Partidas recentes" action={<Link href={href("partidas",{clube_id:id})}>Todas as partidas ›</Link>}><Results section="partidas" rows={matches}/></Panel>
  </Frame>;
}
