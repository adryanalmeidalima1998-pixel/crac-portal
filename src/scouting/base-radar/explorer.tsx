import { Shield, ArrowUpRight, TrendingUp, TrendingDown, Bell } from "lucide-react";
import { ActionForm, SubmitButton } from "@/scouting/ds/form";
import { followSignal } from "./actions";
import Link from "next/link";
import { BRAZIL_STATES, BRAZIL_VIEWBOX } from "./map";
import type { competitions, Filters, Row } from "./data";

export type Competition = NonNullable<Awaited<ReturnType<typeof competitions>>>[number];
export const signals:Record<string,string> = {
  ascensao:"Ascensão", perda_espaco:"Perda de espaço", regularidade:"Regularidade", produtividade:"Produtividade",
  clubes_emergentes:"Talentos fora do radar", club_change:"Mudança de clube", first_higher_category:"Categoria superior",
  start_streak:"Sequência de titularidades", goal_streak:"Sequência de gols",goal_growth:"Crescimento em gols",
  minutes_increase:"Ganho de espaço",space_loss:"Perda de espaço"
};
export const detailHref=(section:string,id:string|number|null)=>"/scouting/base-radar/"+section+"/"+id;

export function href(section:string,q:Record<string,string|undefined>={}) {
  const params=new URLSearchParams();
  for(const [k,v] of Object.entries(q)) if(v) params.set(k,v);
  return "/scouting/base-radar/"+section+(params.size?"?"+params:"");
}
export function matches(c:Competition,q:Filters) {
  return (!q.temporada || String(c.season)===q.temporada) && (!q.categoria || c.category===q.categoria)
    && (!q.uf || (c.state??"CBF")===q.uf) && (!q.competicao || String(c.id)===q.competicao);
}
const unique=(values:string[])=>[...new Set(values)].sort((a,b)=>a.localeCompare(b,"pt-BR",{numeric:true}));
export function FilterBar({section,q,catalog}:{section:string;q:Filters;catalog:Competition[]}) {
  function select(key:keyof Filters,label:string,options:[string,string][],all="Todos") {
    return <label>{label}<select name={key} defaultValue={q[key]??""}><option value="">{all}</option>{options.map(([value,title])=><option key={value} value={value}>{title}</option>)}</select></label>;
  }
  const pairs=(v:string[]):[string,string][]=>v.map(x=>[x,x]);
  const types=section==="radar"?Object.keys(signals).slice(0,5):section==="movimentacoes"?["club_change","first_higher_category"]:Object.keys(signals).slice(5);
  const scoped=!["clubes","watchlist","comparador"].includes(section);
  const textLabel:Record<string,string>={atletas:"Atleta ou clube",partidas:"Clube ou competição",clubes:"Nome do clube",competicoes:"Nome da competição",comparador:"Nome do atleta",watchlist:"Atleta ou clube"};
  const events=section==="alertas" || section==="movimentacoes";
  return <form className="br-filters" action={href(section)}>
    <label className="br-search">{textLabel[section]??"Buscar no recorte"}<input type="search" maxLength={100} name="busca" defaultValue={q.busca} placeholder="Pesquisar…"/></label>
    {scoped&&select("temporada","Temporada",pairs(unique(catalog.map(c=>String(c.season))).reverse()),"Todas")}
    {(scoped||section==="clubes")&&select("uf",section==="clubes"?"UF do clube":"UF da competição",pairs(section==="clubes"?BRAZIL_STATES.map(s=>s.uf).sort():unique(catalog.map(c=>c.state??"CBF"))))}
    {scoped&&select("categoria","Categoria",pairs(unique(catalog.map(c=>c.category))),"Todas")}
    {scoped&&section!=="competicoes"&&select("competicao","Competição",catalog.map(c=>[String(c.id),c.name+" · "+c.season]),"Todas")}
    {["radar","alertas"].includes(section)&&select("tipo","Tipo",types.map(k=>[k,signals[k]]))}
    {section==="movimentacoes" && <input type="hidden" name="tipo" value={q.tipo??"club_change"}/>}
    {["atletas","partidas"].includes(section) && q.clube_id && <input type="hidden" name="clube_id" value={q.clube_id}/>}
    {section==="alertas"&&select("prioridade","Prioridade",[["alta","Alta"],["media","Média"],["baixa","Baixa"]],"Todas")}
    {events&&<><label>Do jogo em<input type="date" name="de" defaultValue={q.de} max={q.ate}/></label><label>Até<input type="date" name="ate" defaultValue={q.ate} min={q.de}/></label></>}
    {section==="atletas"&&<><label>Minutos mínimos<input name="minimo" type="number" min={0} max={99999} defaultValue={q.minimo}/></label>{select("ordem","Ordenar por",[["gols","Mais gols"]],"Mais minutos")}</>}
    <button className="btn">Filtrar</button><Link href={href(section)}>Limpar</Link>
  </form>;
}
export function Coverage({catalog,q}:{catalog:Competition[];q:Filters}) {
  const scoped=catalog.filter(c=>matches(c,{...q,uf:""})&&c.name.toLocaleLowerCase().includes((q.busca??"").trim().toLocaleLowerCase()));
  const rows=scoped.filter(c=>matches(c,q));
  const states=new Set(scoped.map(c=>c.state).filter(Boolean));
  return <><div className="br-kpis">{[[rows.length,"Competições"],[rows.reduce((n,c)=>n+c.games,0),"Partidas registradas"],[new Set(rows.map(c=>c.state).filter(Boolean)).size,"UFs no recorte"]].map(([value,label])=><div key={label}><strong>{value.toLocaleString("pt-BR")}</strong><span>{label}</span></div>)}</div>
    <div className="br-coverage"><section className="br-panel"><h2>Cobertura por estado</h2><svg viewBox={BRAZIL_VIEWBOX} aria-label="Selecionar competição por estado">{BRAZIL_STATES.map(s=>{
      const available=states.has(s.uf);
      const shape=<><path d={s.d} fill={s.uf===q.uf?"#cb922d":available?"#44798b":"#dfe6e9"} stroke="white" strokeWidth={1.5}/>{available&&s.r>=14&&<text x={s.lx} y={s.ly} textAnchor="middle" fill="white" fontSize={17} fontWeight={700}>{s.uf}</text>}</>;
      return available?<a key={s.uf} href={href("competicoes",{...q,uf:s.uf===q.uf?"":s.uf})}><title>{s.name}</title>{shape}</a>:<g key={s.uf}>{shape}</g>;
    })}</svg></section><section className="br-panel"><h2>Competições {q.uf&&"· "+q.uf}</h2><div className="br-scroll">{rows.map(c=><Link className="br-item" key={c.id} href={detailHref("competicoes",c.id)}><b className="br-tag">{c.state??"CBF"}</b><span><strong>{c.name}</strong><small>{c.category} · {c.season}</small></span><em>{c.games} jogos ›</em></Link>)}{!rows.length&&<p>Nenhuma competição neste recorte.</p>}</div></section></div></>;
}
const date=(value:unknown)=>String(value??"").split("-").reverse().join("/");
const labels:Record<string,string>={atleta:"Atleta",nome:"Atleta",clube:"Clube",competicao:"Competição",temporada:"Temporada",jogos:"Jogos",titular:"Titularidades",minutos:"Minutos",gols:"Gols",colocacao:"Posição",uf:"UF"};
export function Results({section,rows,canTrack=false}:{section:string;rows:Row[];canTrack?:boolean}) {
  if(!rows.length) return <div className="br-empty"><strong>Nenhum resultado neste recorte</strong><p>Ajuste a busca ou os filtros para ampliar a consulta.</p></div>;
  if(section==="partidas") return <div>{rows.map(r=><Link href={detailHref("partidas",r.id)} key={r.id} className="br-match br-match-link"><div><small>{date(r.data)}</small><strong>{r.competicao}</strong></div><span>{r.mandante}</span><b>{r.casa??"–"} × {r.fora??"–"}</b><span>{r.visitante} <span aria-hidden="true">›</span></span></Link>)}</div>;
  if(section==="movimentacoes") return <MovementTable rows={rows}/>;
  if(section==="alertas") return <AlertCards rows={rows}/>;
  if(section==="radar") return <div>{rows.map(r=><article className="br-event" key={r.id}><div><span className="br-tag">{signals[String(r.tipo)]??r.tipo}</span><small>{r.data?date(r.data):r.competicao}</small></div><Link href={detailHref("atletas",r.atleta_id)}>{r.atleta??r.titulo}</Link><p>{r.contexto}</p>{canTrack&&r.atleta_id&&<ActionForm action={followSignal}><input type="hidden" name="id" value={r.atleta_id}/><input type="hidden" name="signal" value={String(r.id??"")}/><div><SubmitButton variant="ghost">Levar para observação</SubmitButton></div></ActionForm>}{r.pontos!=null&&<span className="br-score">{r.pontos} pts</span>}</article>)}</div>;
  if(section==="clubes") return <div className="br-club-grid">{rows.map(r=><Link className="br-club-card" key={r.id} href={detailHref("clubes",r.id)}>
    <div className="br-club-meta"><Shield size={22}/><span>{BRAZIL_STATES.find(s=>s.uf===r.uf)?.name??r.uf??"UF indisponível"}</span><ArrowUpRight size={17}/></div>
    <strong>{r.clube}</strong><div className="br-club-count"><span><b>{r.atletas}</b> atletas</span><span><b>{r.competicoes}</b> competições</span></div>
  </Link>)}</div>;
  const cols=Object.keys(rows[0]).filter(k=>Object.hasOwn(labels,k));
  return <div className="br-table"><table><thead><tr>{cols.map(k=><th key={k}>{labels[k]}</th>)}</tr></thead><tbody>{rows.map((r,i)=><tr key={i}>{cols.map(k=><td key={k}>{["atleta","nome"].includes(k)&&r.atleta_id?<Link href={detailHref("atletas",r.atleta_id)}>{r[k]}</Link>:k==="competicao"&&r.cid?<Link href={detailHref("competicoes",r.cid)}>{r[k]}</Link>:k==="clube"&&r.clube_id?<Link href={detailHref("clubes",r.clube_id)}>{r[k]}</Link>:k==="colocacao"?<b className="br-tag">{r[k]}º</b>:r[k]??"—"}</td>)}</tr>)}</tbody></table></div>;
}

function MovementTable({rows}:{rows:Row[]}) {
  return <><p className="br-note">A origem e o destino indicam participações registradas em súmula. A confirmação de uma transferência depende do registro oficial.</p>
    <div className="br-table br-moves"><table><thead><tr>{["Atleta","Antes","Passou a aparecer por","Primeiro jogo","Jogos"].map(h=><th key={h}>{h}</th>)}</tr></thead>
    <tbody>{rows.map(r=>{
      const title=String(r.titulo??"");
      const club=r.tipo==="club_change";
      const transition=club?title.match(/— de (.+) para (.+)$/):title.match(/participação registrada no (.+?) \(vinha atuando no (.+)\)$/);
      const before=transition?.[club?1:2];
      const after=transition?.[club?2:1]??(club?r.clube:r.categoria);
      const games=String(r.contexto??"").match(/;\s*(\d+) jogo\(s\)/)?.[1];
      return <tr key={r.id}><td><Link href={detailHref("atletas",r.atleta_id)}>{r.atleta}</Link>{!transition&&<small>{title}</small>}</td>
        <td>{before??"—"}</td><td><strong>{after??"—"}</strong><small>{r.competicao}</small></td><td>{r.data?date(r.data):"—"}</td><td>{games??"—"}</td></tr>;
    })}</tbody></table></div></>;
}
function AlertCards({rows}:{rows:Row[]}) {
  return <div className="br-alert-grid">{rows.map(r=>{
    const up=r.tipo==="minutes_increase",down=r.tipo==="space_loss";
    const Icon=up?TrendingUp:down?TrendingDown:Bell;
    const range=(up||down)?String(r.contexto??"").match(/de (\d+(?:[,.]\d+)?%) para (\d+(?:[,.]\d+)?%)/i):null;
    const priority=({alta:"Alta",media:"Média",baixa:"Baixa"} as Record<string,string>)[String(r.prioridade)];
    return <article key={r.id} className="br-alert-card" data-tone={up?"up":down?"down":"other"}>
      <div className="br-alert-meta"><span><Icon size={16}/>{signals[String(r.tipo)]??r.tipo}</span>{priority&&<small>Prioridade {priority.toLowerCase()}</small>}</div>
      <Link className="br-alert-name" href={detailHref("atletas",r.atleta_id)}>{r.atleta}</Link>
      <small>{[r.clube,r.competicao].filter(Boolean).join(" · ")}</small>
      {range?<div className="br-change"><span>Participação em minutos</span><b>{range[1]} → {range[2]}</b></div>:<p>{String(r.titulo??"").replace(/^.*?:\s*/,"")}</p>}
      <footer><details><summary>Ver evidência</summary><p>{r.contexto??r.titulo}</p></details><small>{r.data?"Jogo em "+date(r.data):"Registro em "+date(r.registrado)}</small></footer>
    </article>;
  })}</div>;
}
