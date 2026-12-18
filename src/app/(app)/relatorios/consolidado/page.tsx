import { Acervo } from "@/components/acervo";
import Link from "next/link";
import { exigirLogin } from "@/server/auth";
import { relatorioClube } from "@/server/relatorios-clube";
import { data } from "@/lib/format";
import s from "../../executivo.module.css";
export const metadata={title:"Relatórios consolidados do clube"};
export default async function Consolidado({searchParams}:{searchParams:Promise<{temporada?:string}>}){
 const u=await exigirLogin(),sp=await searchParams,d=await relatorioClube(u,sp.temporada);
 return <div className={s.page}><header className={s.hero}><div><small>CRAC · Inteligência de gestão</small><h1>Relatórios consolidados</h1><p>Indicadores dos departamentos conforme seu nível de acesso, com origem e referência dos dados.</p></div><Link href="/inteligencia" className="btn btn-ghost">Assistente CRAC</Link></header>
 <section className={s.panel}><form action="/relatorios/consolidado" className={s.filters}><label>Temporada<select name="temporada" defaultValue={d.ano}>{d.temporadas.map(t=><option key={t.ano} value={t.ano}>{t.nome}{t.ano===d.atual?" · atual":""}</option>)}</select></label><button className="btn">Consultar</button><a href={"/api/relatorios/consolidado?formato=pdf&temporada="+d.ano} className="btn btn-ghost">Baixar PDF</a><a href={"/api/relatorios/consolidado?formato=xlsx&temporada="+d.ano} className="btn btn-ghost">Baixar Excel</a></form><p className="small muted">Gerado em {data(d.hoje)}. Cada seção indica se é um retrato de hoje ou da temporada selecionada. Valores inexistentes aparecem como —; não são estimados.</p></section>
 <div className={s.duo}>{d.secoes.map(x=><section key={x.id} className={s.panel}><div className={s.panelHead}><div><h2>{x.titulo}</h2><small className="muted">{x.referencia}</small></div><Link href={x.href}>Abrir fonte</Link></div>{x.indisponivel&&<p className="alert alert-error">Consulta indisponível.</p>}<Acervo lista>{x.indicadores.map((a,k)=><div className={s.row} key={k}><div><strong>{a.nome}</strong>{a.detalhe&&<small>{a.detalhe}</small>}</div><b>{a.valor}</b></div>)}</Acervo>{x.notas?.map((n,k)=><p key={k} className="small muted" style={{marginTop:8}}>{n}</p>)}</section>)}</div></div>;
}
