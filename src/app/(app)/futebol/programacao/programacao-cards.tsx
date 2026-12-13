"use client";
import Link from "next/link";
import { useActionState,useEffect,useRef,useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Pencil, Trash2, MapPin, X, Clock3, CalendarCheck, Coffee, Dumbbell, Flag, Users, Bus, Moon, HeartPulse, ListChecks, Timer } from "lucide-react";
import { CATEGORIAS, NOMES_PERIODOS, PERIODOS, TIPOS, horarioExibido, semanaDias, type DiaProgramacao,type ItemProgramacao,type Periodo } from "@/lib/futebol/programacao-semanal";
import { DIAS,ddmm } from "@/lib/futebol/microciclo";
import { salvarAtividade } from "@/server/actions/programacao-semanal";
import styles from "./programacao.module.css";

const ICONES={apresentacao:CalendarCheck,refeicao:Coffee,reuniao:Users,preparacao:Timer,treino:Dumbbell,jogo:Flag,recuperacao:HeartPulse,folga:Moon,viagem:Bus,outro:ListChecks};
type Edicao={data:string;periodo:Periodo;item?:ItemProgramacao;chave:string};
export function ProgramacaoCards({inicio,hoje,dias,equipe,editar,calendario}:{inicio:string;hoje:string;dias:DiaProgramacao[];equipe:string;editar:boolean;calendario:boolean}){
 const [edicao,setEdicao]=useState<Edicao|null>(null),[mensagem,setMensagem]=useState("");
 const router=useRouter();
 function abrir(data:string,periodo:Periodo="manha",item?:ItemProgramacao){setMensagem("");setEdicao({data,periodo,item,chave:crypto.randomUUID()});}
 function concluir(msg:string){setEdicao(null);setMensagem(msg);router.refresh();}
 return <>
  <div className={styles.tools}><div className={styles.legend}><span><i style={{background:CATEGORIAS.treino.cor}}/> Treinos</span><span><i style={{background:CATEGORIAS.jogo.cor}}/> Jogos</span><span><i style={{background:CATEGORIAS.refeicao.cor}}/> Alimentação</span><span><i style={{background:CATEGORIAS.recuperacao.cor}}/> Recovery</span></div>{editar&&<button type="button" className="btn" onClick={()=>abrir(dias.find(d=>d.data===hoje)?.data??inicio)}><Plus size={17}/> Nova atividade</button>}</div>
  {mensagem&&<p className="alert alert-success" role="status">{mensagem}</p>}
  <div className={styles.week}>
   {dias.map((dia,i)=><section key={dia.data} className={styles.day} aria-label={DIAS[i]+" "+ddmm(dia.data)}>
    <header className={`${styles.dayhead} ${dia.data===hoje?styles.today:""}`}><div><span>{DIAS[i]}</span><strong>{ddmm(dia.data)}</strong></div>{dia.data===hoje?<small>Hoje</small>:<small>{dia.itens.length} atv.</small>}</header>
    <div className={styles.daybody}>{PERIODOS.map(p=>{const rows=dia.itens.filter(x=>x.periodo===p);return <div className={styles.period} key={p}>
      <div className={styles.periodhead}><span>{NOMES_PERIODOS[p]}</span>{editar&&<button type="button" title={"Adicionar atividade - "+NOMES_PERIODOS[p]} aria-label={"Adicionar "+NOMES_PERIODOS[p]+" "+ddmm(dia.data)} onClick={()=>abrir(dia.data,p)}><Plus size={15}/></button>}</div>
      {rows.length?rows.map(item=>{const I=ICONES[item.tipo];const cor=CATEGORIAS[item.tipo].cor;return <article id={"atividade-"+item.id} key={item.origem+item.id} className={styles.event} style={{borderLeftColor:cor}}>
        <div className={styles.eventmeta}><span style={{color:cor}}><I size={13}/>{CATEGORIAS[item.tipo].label}</span>{item.origem!=="manual"&&<span title="Vinculado ao calendário esportivo" className={styles.integrado}>Agenda</span>}</div>
        {horarioExibido(item)&&<div className={styles.time}><Clock3 size={12}/>{horarioExibido(item)}</div>}
        <strong className={styles.eventtitle}>{calendario&&item.origem!=="manual"?<Link href={item.origem==="jogo"?"/futebol/jogos/"+item.id:"/futebol/sessoes/"+item.id}>{item.titulo}</Link>:item.titulo}</strong>
        {item.local&&<div className={styles.location}><MapPin size={12}/><span>{item.local}</span></div>}{item.observacao&&<p className={styles.note}>{item.observacao}</p>}
        {editar&&item.origem==="manual"&&<button className={styles.edit} type="button" onClick={()=>abrir(dia.data,p,item)} aria-label={"Editar "+item.titulo}><Pencil size={12}/> Editar</button>}
      </article>}):<div className={styles.empty}>Sem atividade</div>}
    </div>;})}</div>
    {calendario&&<div className={styles.dayactions}><Link href={`/futebol/sessoes/nova?equipe=${equipe}&data=${dia.data}`}>+ Treino</Link><Link href={`/futebol/jogos/novo?equipe=${equipe}&data=${dia.data}`}>+ Jogo</Link></div>}
   </section>)}
  </div>
  {edicao&&<Editor key={edicao.chave} edicao={edicao} inicio={inicio} fechar={()=>setEdicao(null)} concluir={concluir}/>}
 </>;
}
function Editor({edicao,inicio,fechar,concluir}:{edicao:Edicao;inicio:string;fechar:()=>void;concluir:(msg:string)=>void}){
 const [estado,act,pending]=useActionState(salvarAtividade,null),[remover,setRemover]=useState(false),dialog=useRef<HTMLDialogElement>(null);
 const item=edicao.item;
 useEffect(()=>{dialog.current?.showModal();},[]);
 useEffect(()=>{if(estado?.ok)concluir(estado.ok);},[estado?.ok]); // eslint-disable-line react-hooks/exhaustive-deps
 return <dialog className={styles.modal} ref={dialog} onCancel={e=>{e.preventDefault();if(!pending)fechar()}}>
  <form action={act} className={styles.form}>
   <input type="hidden" name="inicio" value={inicio}/><input type="hidden" name="id" value={item?.id??""}/><input type="hidden" name="versao" value={item?.versao??0}/><input type="hidden" name="chave_envio" value={edicao.chave}/><input type="hidden" name="acao" value={remover?"cancelar":"salvar"}/>
   <header><div><h2>{item?"Editar atividade":"Nova atividade"}</h2><p>As alterações salvas ficam visíveis para todos os departamentos.</p></div><button type="button" className="btn btn-ghost btn-sm" aria-label="Fechar" disabled={pending} onClick={fechar}><X size={19}/></button></header>
   {estado?.erro&&<p className="alert alert-error" role="alert">{estado.erro}</p>}
   {remover?<p className="alert alert-info">Retirar “{item?.titulo}” da programação? O histórico será preservado.</p>:<>
    {item?<label>Dia<select name="datas" defaultValue={edicao.data}>{semanaDias(inicio).map((d,i)=><option key={d} value={d}>{DIAS[i]} · {ddmm(d)}</option>)}</select></label>:<fieldset className={styles.repeat}><legend>Dias da atividade (selecione um ou mais)</legend>{semanaDias(inicio).map((d,i)=><label key={d}><input type="checkbox" name="datas" value={d} defaultChecked={d===edicao.data}/><span>{DIAS[i].slice(0,3)}<small>{ddmm(d)}</small></span></label>)}</fieldset>}
    <div className={styles.fields}><label>Período<select name="periodo" defaultValue={item?.periodo??edicao.periodo}>{PERIODOS.map(p=><option key={p} value={p}>{NOMES_PERIODOS[p]}</option>)}</select></label><label>Categoria<select name="tipo" defaultValue={item?.tipo??"apresentacao"}>{TIPOS.map(t=><option key={t} value={t}>{CATEGORIAS[t].label}</option>)}</select></label></div>
    <label>Atividade<input name="titulo" maxLength={90} minLength={2} required defaultValue={item?.titulo??""} placeholder="Ex.: Apresentação e café da manhã"/></label>
    <div className={styles.fields}><label>Horário fixo<input type="time" name="horario" defaultValue={item?.horario??""}/></label><label>Ou referência do horário<input name="horario_texto" maxLength={40} placeholder="Ex.: Após o treino" defaultValue={item?.horario_texto??""}/></label></div>
    <label>Local<input name="local" maxLength={100} defaultValue={item?.local??""} placeholder="Ex.: CT ou Arena Rifertil"/></label>
    <label>Orientação operacional<textarea name="observacao" maxLength={180} rows={2} defaultValue={item?.observacao??""} placeholder="Somente informações compartilháveis com todas as áreas."/></label>
   </>}
   <footer>{item&&!remover&&<button type="button" className="btn btn-ghost" onClick={()=>setRemover(true)}><Trash2 size={16}/> Remover</button>}<div className={styles.formspacer}/><button type="button" className="btn btn-ghost" disabled={pending} onClick={()=>remover?setRemover(false):fechar()}>{remover?"Voltar":"Cancelar"}</button><button className="btn" disabled={pending}>{pending?"Salvando...":remover?"Confirmar remoção":"Salvar programação"}</button></footer>
  </form>
 </dialog>;
}
