import Link from "next/link";
import { detailHref } from "./explorer";
import type { Row } from "./data";

const number=(value:Row[string])=>value==null||!Number.isFinite(Number(value))?null:Number(value);
const date=(value:Row[string])=>typeof value==="string"?value.split("-").reverse().join("/"):"Data indisponível";
const palette={primary:"var(--br-teal)",secondary:"#65869a",yellow:"#ad730c",red:"#a83e4b",pale:"#bdcbd1"};
type Series={key:string;label:string;color:string};
const minutes:Series[]=[{key:"minutos",label:"Minutos",color:palette.primary}];
const goals:Series[]=[{key:"gols",label:"Gols",color:palette.primary}];
const cards:Series[]=[{key:"amarelos",label:"Amarelos",color:palette.yellow},{key:"vermelhos",label:"Vermelhos",color:palette.red}];

function MatchBars({title,rows,series}:{title:string;rows:Row[];series:Series[]}){
  const scale=Math.max(1,...rows.map(row=>series.reduce((n,s)=>n+(number(row[s.key])??0),0)));
  return <figure className="br-chart">
    <figcaption><h3>{title}</h3><small>Máx. da escala: {scale}</small></figcaption>
    {series[0].key==="minutos"?<div className="br-chart-legend"><span><i style={{background:palette.primary}}/>Oficial</span><span><i className="br-estimated"/>Estimada</span><span>— Sem minutagem</span></div>
      :<div className="br-chart-legend">{series.map(s=><span key={s.key}><i style={{background:s.color}}/>{s.label}</span>)}</div>}
    <div className="br-chart-scroll">
      <div className="br-bar-series" style={{gridTemplateColumns:`repeat(${rows.length}, minmax(58px, 1fr))`}}>
        {rows.map(row=>{
          const values=series.map(s=>number(row[s.key]));
          const measured=values.some(v=>v!=null);
          const opponent=row.clube_id===row.mandante_id?row.visitante:row.mandante;
          const label=date(row.data)+" · "+opponent+" · "+series.map((s,i)=>s.label+": "+(values[i]??"indisponível")).join(", ")+(series[0].key==="minutos"&&row.qualidade==="estimated"?" · minutagem estimada":"");
          return <Link key={row.id} className="br-bar-point" href={detailHref("partidas",row.id)} title={label} aria-label={label}>
            <div className="br-bar-area"><div className="br-bar-stack">
              <b>{measured?values.filter(v=>v!=null).join(" / "):"—"}</b>
              {series.map((s,i)=><i key={s.key} className={s.key==="minutos"&&row.qualidade==="estimated"?"br-estimated":undefined} style={{height:(values[i]??0)/scale*88,backgroundColor:s.color}}/>)}
            </div></div><small>{row.data?date(row.data).slice(0,5):"—"}</small>
          </Link>;
        })}
      </div>
    </div>
  </figure>;
}

export function AthleteCharts({history}:{history:Row[]}){
  if(!history.length) return null;
  const rows=[...history].reverse();
  return <section className="br-panel br-charts">
    <div className="br-panelhead"><h2>Evolução jogo a jogo</h2><small>{rows.length} {rows.length===1?"partida":"partidas"} neste recorte</small></div>
    <MatchBars title="Minutos por partida" rows={rows} series={minutes}/>
    <div className="br-detail-grid">
      <MatchBars title="Gols por partida" rows={rows} series={goals}/>
      <MatchBars title="Cartões por partida" rows={rows} series={cards}/>
    </div>
  </section>;
}

export function RankingBars({title,rows,metric,label,linkTo,idKey}:{title:string;rows:Row[];metric:string;label:string;linkTo:string;idKey:string}){
  const visible=rows.filter(r=>Number(r[metric])>0).slice(0,6);
  const max=Math.max(1,...visible.map(r=>Number(r[metric])));
  return <figure className="br-chart br-chart-rank"><figcaption><h3>{title}</h3></figcaption>
    {visible.length?<ol>{visible.map(row=><li key={row[idKey]}>
      <Link href={detailHref(linkTo,row[idKey])}><span>{row[label]}</span><b>{Number(row[metric]).toLocaleString("pt-BR")}</b></Link>
      <div className="br-rank-track" aria-hidden="true"><i style={{width:(Number(row[metric])/max*100)+"%"}}/></div>
    </li>)}</ol>:<p className="br-detail-note">Sem registros para este gráfico.</p>}
  </figure>;
}
export function ResultsBreakdown({summary}:{summary:Row}){
  const results=[
    {label:"Vitórias dos mandantes",value:Number(summary.vitorias_mandante??0),color:palette.primary},
    {label:"Empates",value:Number(summary.empates??0),color:palette.pale},
    {label:"Vitórias dos visitantes",value:Number(summary.vitorias_visitante??0),color:palette.secondary},
  ];
  const total=results.reduce((n,r)=>n+r.value,0);
  return <figure className="br-chart"><figcaption><h3>Distribuição dos resultados</h3><small>{total.toLocaleString("pt-BR")} jogos com placar</small></figcaption>
    {total>0?<><div className="br-result-track" aria-hidden="true">{results.filter(r=>r.value>0).map(r=><i key={r.label} style={{width:r.value/total*100+"%",background:r.color}}/>)}</div>
      <div className="br-result-legend">{results.map(r=><div key={r.label}><span><i style={{background:r.color}}/>{r.label}</span><b>{r.value.toLocaleString("pt-BR")}</b></div>)}</div></>:<p className="br-detail-note">Sem placares disponíveis.</p>}
  </figure>;
}

const eventLabels:Record<string,string>={goal:"Gol",own_goal:"Gol contra",penalty_goal:"Gol de pênalti",yellow:"Amarelo",second_yellow:"Segundo amarelo",red:"Vermelho",sub_in:"Entrada",sub_out:"Saída"};
export function MatchTimeline({events}:{events:Row[]|null}){
  if(!events?.length) return null;
  const highlights=events.filter(r=>["goal","own_goal","penalty_goal","yellow","second_yellow","red"].includes(String(r.evento)));
  if(!highlights.length) return null;
  return <section className="br-panel"><h2>Linha do tempo · Gols e cartões</h2>
    <ol className="br-timeline">{highlights.map(r=>{
      const kind=String(r.evento);
      const color=kind==="yellow"||kind==="second_yellow"?palette.yellow:kind==="red"?palette.red:palette.primary;
      return <li key={r.id} style={{borderLeftColor:color}}>
        <div><small>{r.tempo!=null?`${r.tempo}º tempo`:"Tempo não informado"}</small><b>{r.minuto!=null?`${r.minuto}′`:"—"}</b></div>
        <span className="br-timeline-kind" style={{color}}>{eventLabels[kind]}</span>
        {r.atleta_id?<Link href={detailHref("atletas",r.atleta_id)}>{r.atleta??"Atleta"}</Link>:r.atleta}
        <small>{r.clube}</small>
      </li>;
    })}</ol>
  </section>;
}
