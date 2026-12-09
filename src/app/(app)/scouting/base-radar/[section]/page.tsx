import Link from "next/link";
import { hasRoyalWorkspace, watchPlace } from "@/scouting/royal-workspace";
import { notFound, redirect } from "next/navigation";
import { Bookmark, MapPinned, UsersRound, Shield, CalendarDays, Radar, Bell, ArrowRightLeft, Trophy, Columns2 } from "lucide-react";
import { scoutContext, listWatch } from "@/scouting/queries";
import { competitions, browse, profiles, type Area } from "@/scouting/base-radar/data";
import { menu } from "@/scouting/base-radar/menu";
import { Coverage, FilterBar, Results, href, detailHref, matches } from "@/scouting/base-radar/explorer";
import "./radar.css";

const icons={competicoes:MapPinned,atletas:UsersRound,clubes:Shield,partidas:CalendarDays,radar:Radar,
  alertas:Bell,movimentacoes:ArrowRightLeft,rankings:Trophy,comparador:Columns2,watchlist:Bookmark};
type Params=Record<string,string|undefined>;
const validId=(s?:string)=>s && /^[1-9]\d{0,17}$/.test(s)?s:"";

export default async function Section({params,searchParams}:{params:Promise<{section:string}>;searchParams:Promise<Params>}) {
  const ctx=await scoutContext();
  const {section}=await params;
  if(!hasRoyalWorkspace(ctx.tenant.slug)||!Object.hasOwn(menu,section)) notFound();
  const key=section as keyof typeof menu;
  const raw=await searchParams;
  const q:Params=Object.fromEntries(Object.entries(raw).filter(([,v])=>typeof v==="string"));
  if(key==="movimentacoes" && q.tipo!=="first_higher_category") q.tipo="club_change";
  if(key==="atletas" && validId(q.id)) redirect(detailHref("atletas",validId(q.id)));
  if(key==="observacao" || key==="mapa-clubes") notFound();
  const Icon=icons[key];
  const header=<header className="br-header"><div className="br-title"><Icon size={27}/><h1>{menu[key]}</h1></div></header>;
  const frame=(content:React.ReactNode)=><div className="br-work">{header}{content}</div>;
  const unavailable=()=>frame(<div className="br-empty" role="status">{process.env.BASE_RADAR_DATABASE_URL?"Consulta temporariamente indisponível.":"O acervo aguarda conexão."}</div>);
  if(key==="watchlist"){
    const saved=(await listWatch(ctx.tenant.id)).filter(r=>r.playerKey.startsWith("base-radar:"));
    const term=(q.busca??"").trim().toLocaleLowerCase();
    const rows=saved.filter(r=>(r.name+" "+(r.team??"")).toLocaleLowerCase().includes(term));
    return frame(<><FilterBar section={key} q={q} catalog={[]}/><section className="br-panel"><div className="br-panelhead"><h2>Atletas acompanhados · {rows.length}</h2><Link href={href("observacao")}>Abrir funil de observação ›</Link></div>
      {rows.length?rows.map(r=><Link className="br-item" key={r.id} href={detailHref("atletas",r.playerKey.split(":")[1])}><Bookmark size={18}/><span><strong>{r.name}</strong><small>{r.team}</small></span></Link>):<div className="br-empty"><Bookmark/><h3>{saved.length?"Nenhum atleta encontrado":"Sua watchlist está vazia"}</h3><p>Abra a ficha de um atleta e selecione “Acompanhar {watchPlace(ctx.tenant.slug)}”.</p><Link className="btn" href={href("atletas")}>Explorar atletas</Link></div>}</section></>);
  }
  if(key==="comparador"){
    const ids=[validId(q.a),validId(q.b)].filter(Boolean);
    const rows=await profiles([...new Set(ids)]).catch(()=>null);
    if(!rows) return unavailable();
    const found=q.busca?.trim()?await browse("atletas",1,{busca:q.busca}).catch(()=>null):null;
    const choices=[...new Map((found?.rows??[]).map(r=>[String(r.atleta_id),r])).values()];
    return frame(<><form className="br-filters"><label className="br-search">Buscar atleta pelo nome<input type="search" required name="busca" defaultValue={q.busca}/></label>{ids[0]&&<input type="hidden" name="a" value={ids[0]}/>}<button className="btn">Buscar</button><Link href={href(key)}>Recomeçar</Link></form>
      {q.busca&&<section className="br-panel"><h2>Selecionar atleta</h2>{choices.filter(r=>String(r.atleta_id)!==ids[0]).map(r=><Link className="br-item" key={r.atleta_id} href={href(key,ids[0]?{a:ids[0],b:String(r.atleta_id)}:{a:String(r.atleta_id)})}><strong>{r.atleta}</strong><small>{r.clube}</small></Link>)}{!choices.length&&<p>Nenhum atleta encontrado.</p>}</section>}
      <div className="br-compare">{[0,1].map(i=>{const athlete=rows.filter(r=>String(r.atleta_id)===ids[i]);return <section key={i} className="br-panel"><h2>{athlete[0]?.nome??(i?"Segundo atleta":"Primeiro atleta")}</h2>{athlete.length?<Results section="perfil" rows={athlete}/>:<p>Busque um nome para selecionar o atleta.</p>}</section>})}</div></>);
  }
  const catalog=await competitions().catch(()=>null);
  if(!catalog) return unavailable();
  if(key==="competicoes"){
    const filters={...q,temporada:q.temporada??String(catalog[0]?.season??"")};
    return frame(<><FilterBar section={key} q={filters} catalog={catalog}/><Coverage catalog={catalog} q={filters}/></>);
  }
  const narrowed=Boolean(q.categoria||q.uf||q.competicao||q.temporada);
  const ids=narrowed?catalog.filter(c=>matches(c,q)).map(c=>c.id):undefined;
  const page=Math.min(100000,Math.max(1,parseInt(q.pagina??"1",10)||1));
  const listing=await browse(key as Area,page,q,ids).catch(()=>null);
  if(!listing) return unavailable();
  const titles={atletas:"Participação por clube e competição",clubes:"Diretório de clubes",partidas:"Resultados das partidas",radar:"Sinais de desempenho",alertas:"Alertas recentes",movimentacoes:"Mudanças observadas nas súmulas",rankings:"Artilharia por competição"};
  return frame(<>{key==="movimentacoes"&&<nav className="br-move-tabs" aria-label="Tipo de movimentação">{[["club_change","Mudança de clube"],["first_higher_category","Outra categoria"]].map(([type,title])=><Link key={type} aria-current={q.tipo===type?"page":undefined} href={href(key,{...q,tipo:type,pagina:undefined})}>{title}</Link>)}</nav>}<FilterBar section={key} q={q} catalog={catalog}/><section className="br-panel">
    <div className="br-panelhead"><h2>{titles[key as keyof typeof titles]}</h2><small>{listing.rows[0]?.total!=null && Number(listing.rows[0].total).toLocaleString("pt-BR")+" registros · "}Página {page}</small></div>
    <Results section={key} rows={listing.rows} canTrack={["owner","admin","staff"].includes(ctx.role)}/><nav className="br-pager" aria-label="Páginas de resultados">
      {page>1&&<Link className="btn btn-ghost" href={href(key,{...q,pagina:String(page-1)})}>‹ Anterior</Link>}
      {listing.more&&<Link className="btn btn-ghost" href={href(key,{...q,pagina:String(page+1)})}>Próxima ›</Link>}</nav></section></>);
}
