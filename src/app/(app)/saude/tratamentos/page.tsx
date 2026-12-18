import { Acervo } from "@/components/acervo";
import Link from "next/link";
import { notFound,redirect } from "next/navigation";
import { AtletaLink } from "@/components/atleta-link";
import { PageHead,Vazio } from "@/components/ui";
import { data } from "@/lib/format";
import { addDias } from "@/lib/futebol/microciclo";
import { hojeBR } from "@/lib/periodo";
import { exigirLogin,pode } from "@/server/auth";
import { disponibilidade,podeSaude } from "@/server/saude/disponibilidade";
import { consultarTratamentos } from "@/server/saude/tratamentos";
import { listarTemporadas,temporadaAtual } from "@/server/configuracao";
import { situacaoDoCaso,SITUACOES } from "@/lib/saude/disponibilidade";
import { urlFotoAtleta } from "@/lib/futebol/fotos";
import { Activity,HeartPulse,RefreshCw,ShieldPlus,CalendarClock,Users } from "lucide-react";
import { ImprimirConsulta } from "./imprimir";
import s from "./consulta.module.css";

export const metadata={title:"Departamento médico · consulta"};
const ROTA="/saude/tratamentos";
const ABAS=[["tratamentos","Atletas em Tratamento"],["historico","Histórico"],["registros","Registros DM"],["relatorio","Gerar Relatório"],["graficos","Gráficos"],["recuperacao","Status Recuperação"]] as const;
const STATUS=["Tratamento","Recovery","Manutenção"] as const;
const GRUPO:Record<string,string>={"Tratamento":"red","Recovery":"amber","Manutenção":"blue"};
function diaValido(x:string|undefined):x is string{if(!x||!/^\d{4}-\d{2}-\d{2}$/.test(x))return false;const d=new Date(x+"T12:00:00Z");return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===x;}
function Foto({nome,id}:{nome:string;id:number|null}){const url=urlFotoAtleta(id);return <span className={s.foto}>{url?<img src={url} alt="" loading="lazy"/>:<span>{nome.split(" ").map(x=>x[0]).join("").slice(0,2)}</span>}</span>;}
export default async function Tratamentos({searchParams}:{searchParams:Promise<Record<string,string|undefined>>}){
 const u=await exigirLogin();if(pode(u,"dm"))redirect("/dm");if(!podeSaude(u,"tratamentos"))notFound();
 const sp=await searchParams,hoje=hojeBR().iso,de=diaValido(sp.de)?sp.de:addDias(hoje,-29),ate=diaValido(sp.ate)?sp.ate:hoje;
 const aba=ABAS.some(([id])=>id===sp.aba)?sp.aba!:"tratamentos",p=Number(sp.pagina),pagina=Number.isSafeInteger(p)&&p>0&&p<=1000000?p:1;
 const atleta=sp.atleta?Number(sp.atleta):undefined;if(atleta!==undefined&&(!Number.isSafeInteger(atleta)||atleta<1||atleta>2147483647))notFound();
 const [temporadas,atual]=await Promise.all([listarTemporadas(),temporadaAtual()]);
 const temporada=temporadas.some(t=>String(t.ano)===sp.temporada)?Number(sp.temporada):atual;
 const visao=await consultarTratamentos(u,{equipe:sp.equipe,atleta,de,ate,pagina:aba==="registros"?pagina:1,temporada:aba==="historico"?temporada:undefined});
 if(!visao)notFound();
 const porId=new Map(visao.atletas.map(a=>[a.id,a])),casos=visao.acompanhamentos;
 const qt=(status:string)=>casos.filter(c=>(c.status||"Tratamento")===status).length;
 const estado=STATUS.includes(sp.status as typeof STATUS[number])?sp.status:"Todos";
 const q=(extras:Record<string,string|undefined>={})=>ROTA+"?"+new URLSearchParams(Object.entries({aba,equipe:sp.equipe,atleta:sp.atleta,de,ate,temporada:String(temporada),status:estado,...extras}).filter(([,v])=>v!=null&&v!=="").map(([k,v])=>[k,String(v)]));
 const totalLogs=visao.resumoAtendimentos.reduce((n,x)=>n+x.n,0);
 const todosDisp=aba==="recuperacao"?await disponibilidade(u,{equipe:sp.equipe}).catch(()=>null):null;
 const disp= todosDisp?.filter(a=>porId.has(a.atleta_id)&&(!atleta||a.atleta_id===atleta))??null;
 const icones=[ShieldPlus,HeartPulse,RefreshCw,Activity],kpis=[["Total no DM",casos.length,"slate"],["Tratamento",qt("Tratamento"),"red"],["Recovery",qt("Recovery"),"amber"],["Manutenção",qt("Manutenção"),"blue"]] as const;
 const comFoto=pode(u,"elenco")||pode(u,"dm");
 const registrosTable=<div className="table-wrap"><Acervo><table><thead><tr><th>Data</th><th>Atleta</th><th>Trabalho realizado</th><th>Período</th><th>Pré ou pós-treino</th></tr></thead><tbody>{visao.atendimentos.map(l=><tr key={l.id}><td>{l.data?data(l.data):"—"}</td><td><AtletaLink id={l.atleta_id}>{porId.get(l.atleta_id)?.nome}</AtletaLink></td><td>{l.tipo_trabalho||"A classificar"}</td><td>{l.periodo||"—"}</td><td>{l.pre_pos||"—"}</td></tr>)}</tbody></table></Acervo></div>;
 return <div className={s.root}>
  <PageHead titulo="Departamento médico" kicker="Somente consulta · informações operacionais"><Link className="btn btn-ghost" href="/saude/disponibilidade">Disponibilidade</Link></PageHead>
  <div className={s.kpis}>{kpis.map(([label,n,tone],i)=>{const I=icones[i];return <div key={label} className={s.kpi}><span className={s[tone]}><I size={22}/></span><div><small>{label}</small><strong>{n}</strong></div></div>})}</div>
  <nav className={s.tabs} aria-label="Abas do departamento médico">{ABAS.map(([id,label])=><Link key={id} href={q({aba:id,pagina:undefined})} className={aba===id?s.active:""} aria-current={aba===id?"page":undefined}>{label}</Link>)}</nav>
  {!visao.equipes.length?<Vazio titulo="Nenhuma equipe vinculada a este acesso"/>:<>
    <form action={ROTA} className={s.filters}><input type="hidden" name="aba" value={aba}/>{aba==="historico"?<label>Temporada<select name="temporada" defaultValue={temporada}>{[...new Set([atual,...temporadas.map(t=>t.ano)])].sort((a,b)=>b-a).map(t=><option key={t} value={t}>{t}</option>)}</select></label>:null}
       <label>Equipe<select name="equipe" defaultValue={sp.equipe??""}><option value="">Minhas equipes</option>{visao.equipes.map(e=><option key={e.id} value={e.id}>{e.nome}</option>)}</select></label>
       <label>Atleta<select name="atleta" defaultValue={sp.atleta??""}><option value="">Todos</option>{visao.atletas.map(a=><option key={a.id} value={a.id}>{a.nome} · {a.equipe}</option>)}</select></label>
       {["registros","relatorio","graficos"].includes(aba)&&<><label>De<input type="date" name="de" defaultValue={de}/></label><label>Até<input type="date" name="ate" defaultValue={ate}/></label></>}
       <button className="btn btn-sm">Filtrar</button><Link className="btn btn-ghost btn-sm" href={ROTA+"?aba="+aba}>Limpar</Link>
    </form>
    {aba==="tratamentos"&&<>
      <div className={s.statusTabs}>{["Todos",...STATUS].map(x=><Link key={x} href={q({status:x})} className={x===estado?s.active:""}>{x} <span>{x==="Todos"?casos.length:qt(x)}</span></Link>)}</div>
      {!casos.length?<Vazio titulo="Nenhum acompanhamento em andamento"/>:STATUS.filter(x=>estado==="Todos"||estado===x).map(status=>{const grupo=casos.filter(c=>(c.status||"Tratamento")===status);if(!grupo.length)return null;return <section key={status} className={s.grupo}><h2><i className={s[GRUPO[status]]}/>{status} <small>{grupo.length}</small></h2><div className={s.cards}>{grupo.map(c=>{const a=porId.get(c.atleta_id)!;return <article key={c.id} className={`${s.case} ${s[GRUPO[status]+"Border"]}`}><header><Foto nome={a.nome} id={comFoto?a.foto_id:null}/><div><AtletaLink id={a.id}>{a.nome}</AtletaLink><span className={s.badge}>{status}</span></div></header><small>Situação esportiva</small><strong>{SITUACOES[situacaoDoCaso(c)]}</strong>{c.conduta&&<div className={s.conduta}><small>Conduta</small><p>{c.conduta}</p></div>}{c.estagio&&<span className={s.stage}>{c.estagio}</span>}<dl><div><dt>Entrada</dt><dd>{c.data_entrada?data(c.data_entrada):"—"}</dd></div><div><dt>Previsão de retorno</dt><dd>{c.previsao_retorno?data(c.previsao_retorno):"A definir"}</dd></div></dl></article>})}</div></section>})}
    </>}
    {aba==="historico"&&<><div className={s.historySummary}><strong>{casos.length}</strong> em acompanhamento <strong>{visao.historico.length}</strong> registros históricos · Temporada {temporada}</div>{Number(temporada)===Number(atual)&&casos.map(c=>{const a=porId.get(c.atleta_id)!;return <article className={s.historyCard} key={"aberto"+c.id}><Foto nome={a.nome} id={comFoto?a.foto_id:null}/><div><b><AtletaLink id={a.id}>{a.nome}</AtletaLink></b> <span className={s.badge}>{c.status||"Tratamento"}</span><p>{c.conduta||"Conduta não registrada"}</p><small>Entrada {c.data_entrada?data(c.data_entrada):"—"}</small></div></article>})}{visao.historico.map(c=>{const a=porId.get(c.atleta_id)!;return <article key={c.id} className={s.historyCard}><Foto nome={a.nome} id={comFoto?a.foto_id:null}/><div><b><AtletaLink id={a.id}>{a.nome}</AtletaLink></b> <span className={s.badge}>{c.data_alta?"Alta registrada":"Acompanhamento histórico"}</span><p>{c.conduta||"Conduta não registrada"}</p><small>{c.data_entrada?data(c.data_entrada):"—"} a {c.data_alta?data(c.data_alta):"—"} · {c.dias_fora??"—"} dias fora {c.estagio_final?"· "+c.estagio_final:""}</small></div></article>})}{!visao.historico.length&&<Vazio titulo="Nenhum caso encerrado registrado nesta temporada"/>}</>}
    {aba==="registros"&&<section className={s.panel}><h2>Registros DM · {totalLogs} atendimentos no período</h2>{de>ate?<p className="alert alert-error">A data inicial deve ser anterior à final.</p>:visao.atendimentos.length?registrosTable:<Vazio titulo="Nenhum atendimento registrado com esses filtros"/>}<div className="toolbar">{pagina>1&&<Link className="btn btn-ghost btn-sm" href={q({pagina:String(pagina-1)})}>Anterior</Link>}{visao.temProxima&&<Link className="btn btn-ghost btn-sm" href={q({pagina:String(pagina+1)})}>Próxima</Link>}</div></section>}
    {aba==="relatorio"&&<section className={s.panel}><div className={s.reportHead}><h2>Relatório operacional do DM</h2><ImprimirConsulta/></div><div id="relatorio-consulta-dm" className={s.relatorio}><div className={s.reportBrand}><img src="/brand/crac-escudo-256.png" alt="CRAC"/><div><h2>CRAC · Relatório do departamento médico</h2><p>Consulta esportiva · {data(de)} a {data(ate)}</p></div></div><h3>Casos em acompanhamento</h3>{casos.length?<Acervo><table><thead><tr><th>Atleta</th><th>Status</th><th>Fase</th><th>Previsão de retorno</th><th>Conduta</th></tr></thead><tbody>{casos.map(c=><tr key={c.id}><td>{porId.get(c.atleta_id)?.nome}</td><td>{c.status||"Tratamento"}</td><td>{c.estagio||"—"}</td><td>{c.previsao_retorno?data(c.previsao_retorno):"—"}</td><td>{c.conduta||"—"}</td></tr>)}</tbody></table></Acervo>:<p>Nenhum caso no escopo.</p>}<h3>Atendimentos no período · {totalLogs}</h3>{visao.resumoAtendimentos.map(x=><p key={x.tipo}>{x.tipo}: {x.n}</p>)}</div></section>}
    {aba==="graficos"&&<section className={s.graphs}><div className={s.panel}><h2>Casos por status</h2>{STATUS.map(x=><div className={s.chartRow} key={x}><span>{x}</span><b>{qt(x)}</b><div className={s.bar}><i style={{width:(casos.length?100*qt(x)/casos.length:0)+"%"}} className={s[GRUPO[x]]}/></div></div>)}</div><div className={s.panel}><h2>Atendimentos por tipo · {totalLogs}</h2>{visao.resumoAtendimentos.length?visao.resumoAtendimentos.map(x=><div className={s.chartRow} key={x.tipo}><span>{x.tipo}</span><b>{x.n}</b><div className={s.bar}><i className={s.blue} style={{width:100*x.n/totalLogs+"%"}}/></div></div>):<Vazio titulo="Nenhum atendimento no período"/>}</div></section>}
    {aba==="recuperacao"&&<section className={s.panel}><h2><CalendarClock size={17}/> Status de recuperação e disponibilidade</h2>{disp===null?<Vazio titulo="Não foi possível consultar a disponibilidade"/>:disp.length?<div className="table-wrap"><Acervo><table><thead><tr><th>Atleta</th><th>Disponibilidade esportiva</th><th>Previsão de retorno</th><th>Atualizado</th></tr></thead><tbody>{disp.sort((a,b)=>["indisponivel","restrito","disponivel"].indexOf(a.situacao)-["indisponivel","restrito","disponivel"].indexOf(b.situacao)).map(a=><tr key={a.atleta_id}><td><AtletaLink id={a.atleta_id}>{a.nome}</AtletaLink></td><td><span className={`disp disp-${a.situacao}`}>{SITUACOES[a.situacao]}</span></td><td>{a.previsao_retorno?data(a.previsao_retorno):"—"}</td><td>{a.atualizado_em?data(a.atualizado_em):"—"}</td></tr>)}</tbody></table></Acervo></div>:<Vazio titulo="Nenhum atleta no escopo"/>}</section>}
  </>}
  <p className="small muted">Consulta de tratamentos, condutas, atendimentos e disponibilidade no escopo autorizado. Diagnóstico, exames, observações clínicas e edição permanecem no acesso médico autorizado.</p>
 </div>
}
