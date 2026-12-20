import { Acervo } from "@/components/acervo";
import Link from "next/link";
import { notFound } from "next/navigation";
import { exigirLogin } from "@/server/auth";
import { listarOperacoes } from "@/server/operacao-jogos";
import { podeOperacao,gerenciaOperacao,resumoOperacao } from "@/lib/operacao-jogos";
import { data } from "@/lib/format";
import { hojeBR } from "@/lib/periodo";
import s from "../executivo.module.css";
export const metadata={title:"Operação de partidas"};
export default async function Operacao({searchParams}:{searchParams:Promise<{temporada?:string;filtro?:string}>}){
 const u=await exigirLogin();if(!podeOperacao(u.perfil))notFound();
 const sp=await searchParams,d=await listarOperacoes(u,typeof sp.temporada==="string"?sp.temporada:undefined);
 const hoje=hojeBR().iso,lista=d.jogos.filter(j=>sp.filtro==="passados"?j.data<hoje:sp.filtro==="todos"?true:j.data>=hoje&&j.status!=="cancelado");
 const abertos=d.jogos.filter(j=>j.aberto&&j.status!=="cancelado"),gestor=gerenciaOperacao(u.perfil);
 return <div className={s.page}><header className={s.hero}><div><small>CRAC · Operação esportiva · {d.ano}</small><h1>Operação de partidas</h1><p>Planejamento integrado dos jogos da equipe profissional, alimentado pela agenda do clube.</p></div><Link className="btn btn-ghost" href="/">Início</Link></header>
 <div className={s.metrics}><div className={s.metric}><small>Jogos na temporada</small><strong>{d.jogos.length}</strong></div><div className={s.metric}><small>Operações iniciadas</small><strong>{abertos.length}</strong></div><div className={s.metric}><small>Jogos futuros sem operação</small><strong>{d.jogos.filter(j=>!j.aberto&&j.data>=hoje&&j.status!=="cancelado").length}</strong></div><div className={s.metric}><small>Bloqueios {gestor?"do clube":"dos seus departamentos"}</small><strong>{abertos.reduce((n,j)=>n+resumoOperacao(j.tarefas).bloqueadas,0)}</strong></div></div>
 <section className={s.panel}><form action="/operacao" className={s.filters}><label>Temporada<select name="temporada" defaultValue={d.ano}>{d.temporadas.map(t=><option key={t.ano} value={t.ano}>{t.nome}</option>)}</select></label><label>Jogos<select name="filtro" defaultValue={sp.filtro??"proximos"}><option value="proximos">Próximos</option><option value="passados">Anteriores</option><option value="todos">Todos</option></select></label><button className="btn">Aplicar</button>{gestor&&<Link className="btn btn-ghost" href="/futebol">Agenda e microciclo</Link>}{["admin","executivo"].includes(u.perfil)&&<Link className="btn btn-ghost" href="/operacao/piloto">Piloto</Link>}</form>
 <Acervo lista grade nome="partidas">{lista.map(j=>{const r=resumoOperacao(j.tarefas);return <article key={j.id} className={s.row}><div><small>{data(j.data)} {j.horario??"· Horário a definir"} · {j.mando==="casa"?"Em casa":j.mando==="fora"?"Fora":"Campo neutro"} · {j.competicao??"Competição a definir"}</small><strong>{j.mando==="fora"?j.adversario+" × CRAC":"CRAC × "+j.adversario}</strong><p>{j.local??"Local a confirmar"} · {j.status}</p>{j.aberto?<><p>{r.concluidas}/{r.total} tarefas aplicáveis concluídas · {r.bloqueadas} bloqueio(s) {gestor?"":"· seu escopo"}</p><div className={s.progress}><i style={{width:r.pct+"%"}}/></div></>:<span className="badge badge-muted">Operação ainda não iniciada</span>}</div><Link href={"/operacao/"+j.id} className="btn btn-ghost">{j.aberto?"Abrir operação":gestor?"Planejar partida":"Consultar jogo"}</Link></article>})}{!lista.length&&<p className={s.empty}>Não há jogos para este filtro.</p>}</Acervo></section></div>;
}
