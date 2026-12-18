"use client";
import { useEffect,useRef,useState } from "react";
import { usePathname,useRouter } from "next/navigation";
import Link from "next/link";
import { Bot,Send,X,ArrowRight,LoaderCircle,ThumbsUp,ThumbsDown,RotateCcw,ExternalLink } from "lucide-react";
import { perguntarAssistente,feedbackAssistente } from "@/server/actions/inteligencia";
import type { FerramentaId } from "@/lib/assistente/catalogo";
import type { RespostaInteligencia } from "@/server/inteligencia";
import s from "./assistente-crac.module.css";
type Sugestao={id:FerramentaId;texto:string};
type Msg={id:number;pergunta:string;res?:RespostaInteligencia;feedback?:string};
export function ChatAssistente({sugestoes,visivel=true,aoNavegar}:{sugestoes:Sugestao[];visivel?:boolean;aoNavegar?:()=>void}){
 const router=useRouter(),pagina=usePathname(),[input,setInput]=useState(""),[msgs,setMsgs]=useState<Msg[]>([]),[busy,setBusy]=useState(false);
 const scroll=useRef<HTMLDivElement>(null),campo=useRef<HTMLInputElement>(null),seq=useRef(0),emCurso=useRef(false),ultimo=useRef<FerramentaId|undefined>(undefined);
 useEffect(()=>{if(visivel)campo.current?.focus()},[visivel]);
 useEffect(()=>{if(visivel)scroll.current?.scrollTo({top:scroll.current.scrollHeight,behavior:"smooth"})},[msgs,busy,visivel]);
 async function enviar(texto:string,escolha?:FerramentaId,original?:string){
  const q=texto.trim();if(q.length<3||q.length>400||emCurso.current)return;
  emCurso.current=true;setBusy(true);setInput("");const id=++seq.current;
  setMsgs(a=>[...a.slice(-19),{id,pergunta:q}]);
  try{
   const res=await perguntarAssistente({pergunta:original??q,pagina,inicio:new URLSearchParams(window.location.search).get("inicio")??new URLSearchParams(window.location.search).get("de")??undefined,anterior:ultimo.current,escolha});
   if(res.intencao)ultimo.current=res.intencao;
   setMsgs(a=>a.map(m=>m.id===id?{...m,res}:m));
   // Só rotas internas emitidas pelo servidor. A operação protegida valida novamente.
   if(res.navegar&&res.atalho&&res.atalho.href.startsWith("/")&&!res.atalho.href.startsWith("//")&&!res.confirmar){router.push(res.atalho.href);aoNavegar?.();}
  }catch{setMsgs(a=>a.map(m=>m.id===id?{...m,res:{mensagem:"Não foi possível consultar agora. Tente novamente.",secoes:[]}}:m));}
  finally{emCurso.current=false;setBusy(false);campo.current?.focus()}
 }
 async function avaliar(m:Msg,v:string){if(!m.res?.evento)return;const ok=await feedbackAssistente(m.res.evento,v).catch(()=>false);setMsgs(a=>a.map(x=>x.id===m.id?{...x,feedback:ok?v:"erro"}:x))}
 return <div className={s.chat}>
  <div className={s.mensagens} ref={scroll} role="log" aria-live="polite" aria-label="Conversa com o Assistente CRAC">
   {!msgs.length&&<div className={s.boasvindas}><span className={s.marca}><Bot size={30} aria-hidden/></span><h2>Como posso ajudar?</h2><p>Consulte informações do clube ou abra uma rotina usando sua própria linguagem.</p><div className={s.sugestoes}>{sugestoes.map(x=><button type="button" disabled={busy} key={x.id} onClick={()=>enviar(x.texto,x.id)}>{x.texto}<ArrowRight size={14} aria-hidden/></button>)}</div></div>}
   {msgs.map(m=><div key={m.id} className={s.grupo}><p className={s.usuario}>{m.pergunta}</p>{m.res&&<div className={s.resposta}>
    <div className={s.rotulo}><Bot size={16} aria-hidden/> Assistente CRAC</div>
    <p>{m.res.mensagem}</p>
    {m.res.atalho&&<Link className={s.acao} href={m.res.atalho.href} onClick={aoNavegar}>{m.res.confirmar?"Confirmar abertura · ":""}{m.res.atalho.label}<ArrowRight size={15} aria-hidden/></Link>}
    {m.res.cards?.map((x,i)=><Link key={i} className={s.card} href={x.href} onClick={aoNavegar}><b>{x.titulo}</b>{x.detalhe&&<small>{x.detalhe}</small>}<span>Consultar <ArrowRight size={13}/></span></Link>)}
    {m.res.secoes.map(x=><article className={s.card} key={x.id}><div className={s.cardHeader}><b>{x.titulo}</b><Link href={x.href} onClick={aoNavegar}>Fonte <ExternalLink size={12} aria-hidden/></Link></div><small>{x.referencia}</small>{x.indicadores.map((i,k)=><div className={s.indicador} key={k}><span>{i.nome}{i.detalhe&&<small>{i.detalhe}</small>}</span><b>{i.valor}</b></div>)}{x.notas?.map((n,k)=><small key={k}>{n}</small>)}</article>)}
    {m.res.opcoes?.map(x=><button type="button" key={x.id} disabled={busy} className={s.opcao} onClick={()=>enviar(x.texto,x.id,m.pergunta)}>{x.texto}<ArrowRight size={14} aria-hidden/></button>)}
    {m.res.evento&&<div className={s.feedback}><small>{m.feedback==="erro"?"Não foi possível registrar":m.feedback?"Obrigado pelo retorno.":"A resposta ajudou?"}</small><button aria-label="Resposta útil" aria-pressed={m.feedback==="util"} onClick={()=>avaliar(m,"util")}><ThumbsUp size={14}/></button><button aria-label="Resposta não útil" aria-pressed={m.feedback==="nao_util"} onClick={()=>avaliar(m,"nao_util")}><ThumbsDown size={14}/></button></div>}
   </div>}</div>)}
   {busy&&<div className={s.carregando} role="status"><LoaderCircle size={18} aria-hidden/> Consultando o portal...</div>}
  </div>
  <div className={s.rodape}><form className={s.form} onSubmit={e=>{e.preventDefault();void enviar(input)}}><input ref={campo} value={input} onChange={e=>setInput(e.target.value)} aria-label="Mensagem para o Assistente CRAC" placeholder="Digite uma solicitação ou nome..." minLength={3} maxLength={400}/><button type="submit" aria-label="Enviar mensagem" disabled={busy||input.trim().length<3}><Send size={18}/></button></form><div className={s.rodapeInfo}><small>Motor próprio · acesso autorizado</small><button type="button" disabled={busy||!msgs.length} onClick={()=>{setMsgs([]);ultimo.current=undefined;campo.current?.focus()}}><RotateCcw size={12} aria-hidden/> Limpar conversa</button></div></div>
 </div>
}

export function AssistenteGlobal({sugestoes}:{sugestoes:Sugestao[]}){
 const [aberto,setAberto]=useState(false),botao=useRef<HTMLButtonElement>(null),pathname=usePathname();
 const fechar=()=>{setAberto(false);requestAnimationFrame(()=>botao.current?.focus())};
 useEffect(()=>{if(!aberto)return;const key=(e:KeyboardEvent)=>{if(e.key==="Escape"){e.preventDefault();setAberto(false);botao.current?.focus()}};window.addEventListener("keydown",key);return()=>window.removeEventListener("keydown",key)},[aberto]);
 return <div className={s.global+" no-print"}>
  <button ref={botao} type="button" onClick={()=>setAberto(v=>!v)} className={s.flutuante} aria-label={aberto?"Fechar Assistente CRAC":"Abrir Assistente CRAC"} aria-expanded={aberto} aria-controls="assistente-crac-global" hidden={pathname==="/inteligencia"} title="Assistente CRAC"><Bot size={24} aria-hidden/><span>Assistente CRAC</span></button>
  <aside id="assistente-crac-global" className={s.janela} hidden={!aberto} role="dialog" aria-label="Assistente CRAC" aria-modal="false"><header className={s.header}><div className={s.headerTitulo}><Bot size={23} aria-hidden/><div><strong>Assistente CRAC</strong><small>Inteligência operacional</small></div></div><button type="button" aria-label="Fechar assistente" onClick={fechar}><X size={21}/></button></header><ChatAssistente sugestoes={sugestoes} visivel={aberto} aoNavegar={fechar}/></aside>
 </div>;
}
