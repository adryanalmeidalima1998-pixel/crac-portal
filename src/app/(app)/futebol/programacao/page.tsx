import Link from "next/link";
import { CalendarDays, ChevronLeft, ChevronRight, Printer, LayoutGrid, LockKeyhole, CalendarRange } from "lucide-react";
import { exigirLogin } from "@/server/auth";
import { programacaoSemanal } from "@/server/futebol/programacao-semanal";
import { hojeBR } from "@/lib/periodo";
import { inicioSemana } from "@/lib/futebol/programacao-semanal";
import { addDias, ddmm } from "@/lib/futebol/microciclo";
import { ProgramacaoCards } from "./programacao-cards";
import styles from "./programacao.module.css";

export const metadata = {title:"Programação semanal do profissional"};
const caminho="/futebol/programacao";
export default async function Page({searchParams}:{searchParams:Promise<{inicio?:string}>}){
 const u=await exigirLogin(),sp=await searchParams,hoje=hojeBR().iso,inicio=inicioSemana(sp.inicio,hoje),fim=addDias(inicio,6);
 const d=await programacaoSemanal(u,inicio);
 const href=(data:string)=>caminho+"?inicio="+data;
 if(!d)return <div className="card"><h1>Programação semanal</h1><p>Equipe profissional indisponível. Entre em contato com a administração.</p></div>;
 const itens=d.dias.flatMap(x=>x.itens);
 return <div className={styles.root}>
  <section className={styles.hero}>
   <div><div className={styles.eyebrow}><CalendarRange size={15}/> FUTEBOL PROFISSIONAL · CRAC</div><h1>Programação semanal</h1><p>Rotina do elenco e alinhamento entre os departamentos.</p></div>
   <div className={styles.heroActions}><span className={styles.mode}>{d.editar?<LayoutGrid size={15}/>:<LockKeyhole size={15}/>} {d.editar?"Edição da programação":"Somente consulta"}</span><a className="btn" href={"/api/futebol/programacao/pdf?inicio="+inicio}><Printer size={17}/> PDF paisagem</a></div>
  </section>
  <div className={styles.metrics}>
   <div><span>Período</span><strong>{ddmm(inicio)} a {ddmm(fim)}/{fim.slice(0,4)}</strong></div>
   <div><span>Atividades da semana</span><strong>{itens.length}</strong></div>
   <div><span>Treinos e partidas</span><strong>{itens.filter(x=>x.origem!=="manual").length}</strong></div>
   <div><span>Dias programados</span><strong>{d.dias.filter(x=>x.itens.length>0).length} / 7</strong></div>
  </div>
  <div className={styles.weekbar}>
    <div className={styles.weeknav}><Link aria-label="Semana anterior" className="btn btn-ghost btn-sm" href={href(addDias(inicio,-7))}><ChevronLeft size={18}/></Link><Link className="btn btn-ghost btn-sm" href={href(inicioSemana(hoje,hoje))}>Semana atual</Link><Link aria-label="Próxima semana" className="btn btn-ghost btn-sm" href={href(addDias(inicio,7))}><ChevronRight size={18}/></Link></div>
    <form className={styles.dateform} action={caminho}><label><CalendarDays size={16}/> Selecionar semana<input type="date" name="inicio" defaultValue={inicio} min="2000-01-01" max="2100-12-31" aria-label="Escolher data da semana"/></label><button className="btn btn-sm">Ver</button></form>
    <div className={styles.weeklabel}>{ddmm(inicio)} - {ddmm(fim)}</div>
  </div>
  <ProgramacaoCards key={inicio} inicio={inicio} hoje={hoje} dias={d.dias} equipe={d.equipe.id} editar={d.editar} calendario={d.calendario}/>
  <div className={styles.foot}>A programação é compartilhada com todas as áreas autenticadas do clube. Treinos e partidas são lidos diretamente do calendário esportivo; cancelamentos e adiamentos são atualizados na origem. {d.editar&&"Cadastre horários operacionais, refeições, reuniões, recovery, folgas e viagens aqui."}{d.editar&&!d.calendario&&" Os treinos e jogos existentes são exibidos automaticamente. Para cadastrar sessões esportivas diretamente, solicite o vínculo à equipe profissional."}</div>
 </div>;
}
