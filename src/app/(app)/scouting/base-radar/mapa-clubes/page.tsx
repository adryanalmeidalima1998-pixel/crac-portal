import { Acervo } from "@/components/acervo";
import Link from "next/link";
import { hasRoyalWorkspace } from "@/scouting/royal-workspace";
import { notFound } from "next/navigation";
import { scoutContext } from "@/scouting/queries";
import { competitions } from "@/scouting/base-radar/data";
import { clubMarket } from "@/scouting/base-radar/market-data";
import { BRAZIL_STATES,BRAZIL_VIEWBOX } from "@/scouting/base-radar/map";
import { detailHref, href } from "@/scouting/base-radar/explorer";
import "../[section]/radar.css";
import "../workflow.css";

const fields = { minutos:"Minutos registrados", atletas:"Atletas que atuaram", subidas:"Atletas com aparição em categoria superior" } as const;
const fmt = (n:number) => n.toLocaleString("pt-BR");
export default async function MarketPage({searchParams}:{searchParams:Promise<Record<string,string|undefined>>}){
  const {tenant}=await scoutContext();
  if(!hasRoyalWorkspace(tenant.slug)) notFound();
  const q=await searchParams;
  const catalog=await competitions();
  if(!catalog?.length) return <p>Não há competições disponíveis.</p>;
  const seasons=[...new Set(catalog.map(c=>c.season))];
  const season=seasons.find(y=>String(y)===q.temporada)??seasons[0];
  const categories=[...new Set(catalog.map(c=>c.category))].sort((a,b)=>a.localeCompare(b,"pt-BR",{numeric:true}));
  const category=categories.find(c=>c===q.categoria)??"";
  const uf=BRAZIL_STATES.find(s=>s.uf===q.uf)?.uf??"";
  const selected=q.ordem==="atletas"||q.ordem==="subidas"?q.ordem:"minutos";
  const all=await clubMarket(season,"",category);
  if(!all) return <p>Consulta temporariamente indisponível.</p>;
  const data=all.filter(r=>!uf||r.uf===uf).sort((a,b)=>b[selected]-a[selected]||a.clube.localeCompare(b.clube,"pt-BR"));
  const max=Math.max(1,...data.map(r=>r[selected]));
  const page=Math.max(1,Math.min(Math.ceil(data.length/24)||1,Number.parseInt(q.pagina??"1",10)||1));
  const filters={temporada:String(season),categoria:category,uf,ordem:selected};
  const link=(params:Record<string,string>)=>href("mapa-clubes",{...filters,...params});
  const covered=new Set(all.map(x=>x.uf));
  return <div className="br-work br-workflow">
    <header><h1>Mapa de clubes e categorias</h1><p>Explore onde os atletas estão jogando e quais clubes acompanhar em cada categoria.</p></header>
    <form className="br-filters" action={href("mapa-clubes")}>
      <label>Temporada<select name="temporada" defaultValue={season}>{seasons.map(y=><option key={y}>{y}</option>)}</select></label>
      <label>Categoria<select name="categoria" defaultValue={category}><option value="">Todas</option>{categories.map(c=><option key={c}>{c}</option>)}</select></label>
      <label>UF do clube<select name="uf" defaultValue={uf}><option value="">Todas</option>{[...BRAZIL_STATES].sort((a,b)=>a.name.localeCompare(b.name)).map(s=><option key={s.uf} value={s.uf}>{s.name}</option>)}</select></label>
      <label>Ordenar por<select name="ordem" defaultValue={selected}>{Object.entries(fields).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
      <button className="btn">Aplicar</button><Link href={href("mapa-clubes")}>Limpar</Link>
    </form>
    <div className="br-kpis">{[[data.length,"Clubes com atletas em atividade"],[data.reduce((n,r)=>n+r.minutos,0),"Minutos registrados"],[data.reduce((n,r)=>n+r.subidas,0),"Vínculos atleta-clube com aparição em categoria superior"]].map(([value,title])=><div key={title}><strong>{fmt(Number(value))}</strong><span>{title}</span></div>)}</div>
    <div className="br-coverage">
      <section className="br-panel"><h2>Clubes por estado</h2><svg viewBox={BRAZIL_VIEWBOX} aria-label="Selecionar UF do clube">
        {BRAZIL_STATES.map(s=>{
          const active=covered.has(s.uf);
          const shape=<><path d={s.d} fill={s.uf===uf?"#be871f":active?"#42798b":"#dfe7ea"} stroke="white"/><title>{s.name}</title></>;
          return active?<a key={s.uf} aria-label={s.name} href={link({uf:s.uf===uf?"":s.uf})}>{shape}</a>:<g key={s.uf}>{shape}</g>;
        })}
      </svg>{uf&&<Link href={link({uf:""})}>Mostrar todas as UFs</Link>}</section>
      <section className="br-panel"><h2>{fields[selected]}</h2>{!data.length&&<p>Sem clubes neste recorte.</p>}
        <ol className="br-market-bars">{data.filter(r=>r[selected]>0).slice(0,8).map(r=><li key={r.id}>
          <Link href={detailHref("clubes",r.id)}><span>{r.clube} <small>{r.uf}</small></span><b>{fmt(r[selected])}</b></Link>
          <div aria-hidden="true"><i style={{width:(r[selected]/max*100)+"%"}}/></div>
        </li>)}</ol>{data.length>0&&!data.some(r=>r[selected]>0)&&<p>Sem ocorrências para este indicador.</p>}</section>
    </div>
    <section className="br-panel"><h2>Comparativo de clubes</h2>
      <p className="small muted">A minutagem pode incluir estimativas. Aparições em categoria superior são observadas em súmula. Com uma categoria selecionada, ela representa a categoria de destino.</p>
      <div className="br-table"><Acervo><table><thead><tr>{["Clube","UF","Atletas","Minutos","Jogos-atleta estimados","Competições","Outra categoria"].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{data.slice((page-1)*24,page*24).map(r=><tr key={r.id}><td><Link href={detailHref("clubes",r.id)}>{r.clube}</Link></td><td>{r.uf??"—"}</td><td>{fmt(r.atletas)}</td><td>{fmt(r.minutos)}</td><td>{fmt(r.estimados??0)}</td><td>{r.competicoes}</td><td>{r.subidas}</td></tr>)}</tbody></table></Acervo></div>
      {uf&&<div className="br-pager"><Link href={href("partidas",{uf,temporada:String(season),categoria:category})}>Partidas das competições na UF ›</Link></div>}
      {(page>1||data.length>page*24)&&<nav className="br-pager" aria-label="Páginas de clubes">{page>1&&<Link href={link({pagina:String(page-1)})}>‹ Anterior</Link>}{data.length>page*24&&<Link href={link({pagina:String(page+1)})}>Próxima ›</Link>}</nav>}
    </section>
  </div>;
}
