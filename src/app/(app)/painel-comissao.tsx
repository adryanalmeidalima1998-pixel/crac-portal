import Link from "next/link";
import { Activity,CalendarDays,ChevronRight,HeartPulse,ShieldCheck,TriangleAlert,Clock3,MapPin,ArrowRight } from "lucide-react";
import { type DadosComissao } from "@/server/painel-comissao";
import { addDias,DIAS,ddmm } from "@/lib/futebol/microciclo";
import { horarioExibido } from "@/lib/futebol/programacao-semanal";
import { SITUACOES } from "@/lib/saude/disponibilidade";
import { data } from "@/lib/format";
import s from "./inicio.module.css";

const pct=(x:number,y:number)=>y?Math.round(100*x/y):null;
function Metric({label,value,tone="normal"}:{label:string;value:number|string;tone?:"normal"|"red"|"amber"|"green"}){return <div className={s.comMetric}><span>{label}</span><strong className={s["com_"+tone]}>{value}</strong></div>;}
export function PainelComissao({d}:{d:DadosComissao}){
 const dm=d.dm,b=d.bem,sem=d.semana;
 const indis=dm?.filter(a=>a.situacao==="indisponivel")??[],rest=dm?.filter(a=>a.situacao==="restrito")??[],livres=dm?.filter(a=>a.situacao==="disponivel")??[];
 const prioridades=[...indis,...rest];const respostas=b?pct(b.respondeu,b.esperados):null;const diasAtivos=sem?.dias.filter(x=>x.itens.length).length;
 const semanaAtv=sem?.dias.flatMap(x=>x.itens)??[];
 return <div className={s.comDashboard}>
   <div className={s.comHeading}><div><h2>Panorama esportivo</h2><p>{d.escopo?d.escopo+" · ":""}{data(d.hoje)} · Informações operacionais</p></div><span>Dados do portal</span></div>
   <div className={s.comGrid}>
     <section className={s.comCard}><header><span className={s.comIcon}><HeartPulse size={19}/></span><div><h3>Disponibilidade</h3><p>Departamento médico</p></div><Link href={d.dmHref} aria-label="Abrir disponibilidade"><ChevronRight size={18}/></Link></header>
       {dm!==null?<><div className={s.comMetrics}><Metric label="Disponíveis" value={livres.length} tone="green"/><Metric label="Restritos" value={rest.length} tone="amber"/><Metric label="Indisponíveis" value={indis.length} tone="red"/></div><div className={s.comBar} aria-label="Distribuição do elenco">{dm.length>0&&<><i style={{width:`${100*livres.length/dm.length}%`,background:"#16815b"}}/><i style={{width:`${100*rest.length/dm.length}%`,background:"#d39a28"}}/><i style={{width:`${100*indis.length/dm.length}%`,background:"#ce4147"}}/></>}</div><p className={s.comSub}>{dm.length} atletas ativos no escopo</p></>:<p className={s.vazio}>Dados do elenco indisponíveis para este acesso.</p>}
       {prioridades.length>0?<ul className={s.comList}>{prioridades.slice(0,4).map(a=><li key={a.atleta_id}><Link href={d.dmHref+"#atleta-"+a.atleta_id}><div><b>{a.nome}</b><small>{a.previsao_retorno?"Retorno previsto: "+data(a.previsao_retorno):"Sem previsão de retorno"}</small></div><span className={a.situacao==="indisponivel"?s.com_red:s.com_amber}>{SITUACOES[a.situacao]}</span></Link></li>)}</ul>:dm?.length?<p className={s.comSub}><ShieldCheck size={14}/> Nenhuma restrição registrada.</p>:null}
       {d.acompanhamento&&<p className={s.comSub}>{d.acompanhamento.atletas} em acompanhamento DM · {d.acompanhamento.tratamento} tratamento · {d.acompanhamento.recovery} recovery · {d.acompanhamento.manutencao} manutenção</p>}
       <Link className={s.comLink} href="/saude/tratamentos">Ver tratamentos do DM <ArrowRight size={15}/></Link>
     </section>
     <section className={s.comCard}><header><span className={s.comIcon}><Activity size={19}/></span><div><h3>Bem-estar e PSE</h3><p>Prontidão de hoje</p></div><Link href={d.bemHref} aria-label="Abrir bem-estar"><ChevronRight size={18}/></Link></header>
       {b?<><div className={s.comMetrics}><Metric label="Aptos" value={b.pre?b.aptos:"—"} tone="green"/><Metric label="Atenção" value={b.pre?b.atencao.length:"—"} tone="amber"/><Metric label="Críticos" value={b.pre?b.criticos.length:"—"} tone="red"/></div>
       <div className={s.comCoverage}><span>Respostas pré-treino</span><strong>{b.respondeu}/{b.esperados}</strong></div><div className={s.comBar}><i style={{width:`${respostas??0}%`,background:"#087cad"}}/></div><p className={s.comSub}>{b.esperados?respostas+"% dos atletas elegíveis":"Nenhum atleta elegível"} · {b.pos} PSE registrada(s)</p>
       {b.pre===0?<p className={s.vazio}>Sem respostas pré-treino hoje.{d.dataUltima?` Último registro: ${data(d.dataUltima)}.`:""}</p>:<ul className={s.comList}>{[...b.criticos,...b.atencao].slice(0,4).map(a=><li key={a.atleta_id}><Link href={d.bemHref}><div><b>{a.nome}</b><small>{a.pre?.nota!=null?`Prontidão ${Math.round(a.pre.nota*100)}%`:"Sem nota"}</small></div><span className={a.pre?.faixa==="critico"?s.com_red:s.com_amber}>{a.pre?.faixa==="critico"?"Crítico":"Atenção"}</span></Link></li>)}</ul>}
       {b.pre>0&&b.pendentes.length>0&&<p className={s.comSub}><TriangleAlert size={14}/> {b.pendentes.length} elegíveis sem resposta pré-treino</p>}</>:<p className={s.vazio}>Não foi possível consultar os registros.</p>}
       {d.sincronia&&<p className={s.comSub}>{d.sincronia.erro?"Fonte temporariamente indisponível · últimos registros mantidos":d.sincronia.sincronizado_em?"Formulário conferido em "+d.sincronia.sincronizado_em:"Aguardando sincronização"}</p>}
       <Link className={s.comLink} href={d.bemHref}>Abrir painel de bem-estar <ArrowRight size={15}/></Link>
     </section>
     <section className={s.comCard}><header><span className={s.comIcon}><CalendarDays size={19}/></span><div><h3>Programação semanal</h3><p>{ddmm(d.inicio)} a {ddmm(d.fim)}</p></div><Link href={d.semanaHref} aria-label="Abrir programação"><ChevronRight size={18}/></Link></header>
       {sem?<><div className={s.comMetrics}><Metric label="Atividades" value={semanaAtv.length}/><Metric label="Dias com rotina" value={diasAtivos??0}/><Metric label="Jogos" value={semanaAtv.filter(x=>x.tipo==="jogo").length}/></div>{semanaAtv.length?<ul className={s.comList}>{semanaAtv.filter(i=>i.data>=d.hoje).slice(0,3).map(i=><li key={i.origem+i.id}><Link href={d.semanaHref+"#atividade-"+i.id}><time>{ddmm(i.data)}</time><div><b>{i.titulo}</b><small>{horarioExibido(i)||"Horário livre"}{i.local?" · "+i.local:""}</small></div></Link></li>)}</ul>:<p className={s.vazio}>Programação da semana ainda não lançada.</p>}</>:<p className={s.vazio}>Programação indisponível no momento.</p>}
       <Link className={s.comLink} href={d.semanaHref}>Montar ou visualizar a semana <ArrowRight size={15}/></Link>
     </section>
   </div>
   <section className={s.comWeek}><header><div><h2><CalendarDays size={19}/> Visão da semana</h2><p>{ddmm(d.inicio)} a {ddmm(d.fim)} · Atividades por dia</p></div><Link href={d.semanaHref} className="btn btn-ghost btn-sm">Semana completa</Link></header>
     <div className={s.comDays}>{DIAS.map((dia,i)=>{const date=addDias(d.inicio,i),itens=sem?.dias[i]?.itens??[];return <Link key={date} href={d.semanaHref} className={`${s.comDay} ${date===d.hoje?s.comDayHoje:""}`}><div><span>{dia.slice(0,3)}</span><strong>{ddmm(date)}</strong></div>{!sem?<small>Indisponível</small>:itens.length?itens.slice(0,2).map(x=><span key={x.origem+x.id} className={s.comDayEvent}><b>{horarioExibido(x)||"—"}</b>{x.titulo}</span>):<small>Sem atividade</small>}{itens.length>2&&<small>+{itens.length-2} atividade(s)</small>}</Link>})}</div>
   </section>
 </div>
}
