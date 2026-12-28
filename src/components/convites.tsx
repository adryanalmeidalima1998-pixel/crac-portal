"use client";
import {useState,useTransition} from "react";
import {cartoes,loteConvites,setores,sugerirLogin,telefoneBR} from "@/lib/convites";
import type {Perfil} from "@/lib/permissoes";
import type {Pendente} from "@/server/convites";
import {criarConvites,gerirConvite} from "@/server/actions/convites";
import s from "./convites.module.css";

type Linha={nome:string;telefone:string;perfil:string;email:string};
type Saida={email:string;codigo:string|null;telefone:string};
type Props={fila:Pendente[];entidades:{id:string;nome:string}[];grupos:{id:string;nome:string;entidade:string}[];perfis:Partial<Record<Perfil,string>>};
const normal=(x:string)=>x.normalize("NFD").replace(/\p{M}/gu,"").toLowerCase().trim();
const vencido=(p:Pendente)=>p.ate && +p.ate<Date.now();
const prazo=(p:Pendente)=>p.ate?new Date(+p.ate).toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo",dateStyle:"short",timeStyle:"short"}):"";
function baixar(linhas:Linha[]){
  const url=URL.createObjectURL(new Blob([cartoes(linhas)],{type:"text/vcard;charset=utf-8"}));
  const a=document.createElement("a");
  a.href=url;
  a.download="CRAC-contatos.vcf";
  a.click();
  setTimeout(()=>URL.revokeObjectURL(url),2000);
}
function Copiar({texto,rotulo}:{texto:string;rotulo:string}){
  const [estado,mudar]=useState("");
  return <><button type="button" className="btn btn-ghost btn-sm" onClick={async()=>{
    try {await navigator.clipboard.writeText(texto); mudar("Copiado");} catch {mudar("manual");}
  }}>{estado==="Copiado"?estado:rotulo}</button>{estado==="manual"&&<textarea aria-label="Copie a mensagem" readOnly value={texto} onFocus={e=>e.target.select()}/>}</>;
}
export function Convites({fila,entidades,grupos,perfis}:Props){
  const [entrada,setEntrada]=useState(""),[linhas,setLinhas]=useState<Linha[]>([]);
  const [entidade,setEntidade]=useState(entidades.length===1?entidades[0].id:"");
  const [saidas,setSaidas]=useState<Saida[]>([]),[recado,dizer]=useState("");
  const [ocupado,iniciar]=useTransition();
  const [origem,setOrigem]=useState("");
  const [aberto,abrir]=useState(false);
  const perfisAtivos=setores.filter(p=>perfis[p]);
  const aguardando=fila.filter(p=>p.status==="revisao").length;
  const login=()=>location.origin+"/login";
  function conferir(){
    dizer("");
    const lote=entrada.trim().split(/\r?\n/).filter(l=>l.trim()).map(l=>l.split(/[;\t]/).map(c=>c.trim()));
    if(!lote.length||lote.length>30||lote.some(x=>x.length<2||x.length>4||!x[0]||/[\r\n]/.test(x[0])||!telefoneBR(x[1]))){
      dizer("Use até 30 linhas com nome e celular com DDD, separados por ponto e vírgula ou tabulação.");return;
    }
    setLinhas(lote.map(([nome,telefone,setor="",email])=>({
      nome,telefone,perfil:perfisAtivos.find(p=>normal(setor)===p||normal(perfis[p]!)===normal(setor))??"",
      email:email||sugerirLogin(nome)
    })));
  }
  function editar(i:number,valor:Partial<Linha>){
    setLinhas(linhas.map((x,j)=>i===j?{...x,...valor}:x));dizer("");
  }
  function emitir(){
    const dados=loteConvites.safeParse(linhas.map(x=>({...x,entidade})));
    if(!dados.success){dizer("Confira entidade, setor, login individual do clube e possíveis repetições de nome, celular ou login.");return;}
    setOrigem(location.origin);
    iniciar(async()=>{
      const r=await criarConvites(dados.data).catch(()=>null);
      if(!r){dizer("Não foi possível gerar. Confira as contas e atualize a página.");return;}
      setSaidas(r.map((x,i)=>({...x,telefone:dados.data[i].telefone})));
      setLinhas([]);setEntrada("");abrir(false);dizer("Confira o destinatário antes de copiar cada mensagem.");
    });
  }
  function decidir(p:Pendente,f:FormData){
    const tel=telefoneBR(String(f.get("telefone")||""));
    const acao=f.get("acao");
    if(acao!=="aprovar"){f.delete("equipe");f.delete("conferi");}
    if(acao!=="reemitir")f.delete("telefone");
    if(acao==="reemitir"&&!tel){dizer("Informe o celular com DDD para emitir outro link.");return;}
    f.set("id",p.id);f.set("versao",p.versao);
    setOrigem(location.origin);
    iniciar(async()=>{
      const r=await gerirConvite(f).catch(()=>null);
      if(!r){dizer("Confira a equipe, a identidade e a situação atual do convite.");return;}
      setSaidas(itens=>[...itens.filter(x=>x.email!==p.email),...(r.codigo?[{email:p.email,codigo:r.codigo,telefone:tel}]:[])]);
      dizer(acao==="aprovar"?"Acesso liberado para "+p.email+".":r.codigo?"Novo convite gerado. O anterior perdeu a validade.":"Convite cancelado.");
    });
  }
  return <section className={"card stack "+s.caixa} aria-label="Convites de acesso">
    <div className={s.topo}>
      <div><h2>Primeiro acesso</h2><small>{aguardando} para conferir · {fila.length-aguardando} outros convites</small></div>
      <div className="toolbar">
        <button type="button" className="btn btn-ghost btn-sm" onClick={async()=>{
          try{await navigator.clipboard.writeText("Acesse o Portal CRAC com sua conta individual em "+login()+". Para ver o passo a passo do seu setor, abra "+location.origin+"/primeiros-passos");dizer("Mensagem para quem já tem login copiada.");}
          catch{dizer("Envie o acesso existente pelo endereço "+login());}
        }}>Copiar orientação para quem já tem conta</button>
        <button type="button" className="btn btn-sm" aria-expanded={aberto} onClick={()=>abrir(!aberto)}>{aberto?"Fechar":"Convidar equipe"}</button>
      </div>
    </div>
    {aberto&&<fieldset disabled={ocupado} className="stack">
      <label>Relação da equipe
        <textarea rows={3} maxLength={12000} placeholder="Nome completo; celular com DDD; setor; login do clube" value={entrada}
          onChange={e=>{setEntrada(e.target.value);setLinhas([]);dizer("");}}/>
      </label>
      <small>Cole uma linha por pessoa, sem cabeçalho. Separe por ponto e vírgula ou cole as colunas da planilha. Setor e login podem ser definidos na revisão.</small>
      <div className="toolbar"><button className="btn btn-ghost btn-sm" onClick={conferir}>Revisar lista</button>
        {!!linhas.length&&<button className="btn btn-ghost btn-sm" onClick={()=>baixar(linhas)}>Baixar contatos (.vcf)</button>}</div>
      {!!linhas.length&&<>
        <label>Entidade<select value={entidade} onChange={e=>setEntidade(e.target.value)}><option value="">Escolha a entidade</option>{entidades.map(e=><option key={e.id} value={e.id}>{e.nome}</option>)}</select></label>
        <p className="small">Confira os logins sugeridos. Eles identificam contas no portal e não criam caixas de e-mail. Escolha o perfil autorizado. Saúde inclui acesso clínico. Fisioterapia é limitada à equipe definida na liberação.</p>
        {linhas.map((x,i)=><div key={i} className={s.linha}>
          <div><b>{x.nome}</b><br/><small>{x.telefone}</small></div>
          <label>Login individual<input type="email" value={x.email} onChange={e=>editar(i,{email:e.target.value})}/></label>
          <label>Perfil<select value={x.perfil} onChange={e=>editar(i,{perfil:e.target.value})}><option value="">Escolher perfil</option>
            {perfisAtivos.map(p=><option key={p} value={p}>{perfis[p]}</option>)}</select></label>
          <button className="btn btn-ghost btn-sm" onClick={()=>setLinhas(linhas.filter((_,j)=>j!==i))}>Retirar</button>
        </div>)}
        <small>Importe o VCF no aplicativo de contatos do clube. Ele contém apenas nomes e números. Os telefones não ficam salvos em texto no portal.</small>
        <button className="btn" disabled={saidas.length>0} onClick={emitir}>Gerar convites sem liberar acesso</button>
      </>}
    </fieldset>}
    {recado&&<p role="status">{recado}</p>}
    {!!saidas.length&&<div className={s.links}>
      <p>Copie e envie em conversa individual. Os links aparecem só agora, valem por 48 horas e não são enviados automaticamente.</p>
      {saidas.map(x=><div key={x.email} className={s.topo}>
        <div>{x.email} · final {x.telefone.slice(-4)}</div>
        {x.codigo?<Copiar key={x.codigo} rotulo="Copiar mensagem" texto={"Olá! Faça seu pré-cadastro individual no Portal CRAC. Use o celular informado à TI e crie uma senha pessoal. Depois, confirme com a TI para liberação. O link vale por 48 horas. Não compartilhe.\n"+origem+"/primeiro-acesso#"+x.codigo}/>:<small>Confira cadastro existente ou entidade. Nenhum convite criado.</small>}
      </div>)}
      <button type="button" className="btn btn-ghost btn-sm" onClick={()=>setSaidas([])}>Ocultar links</button>
    </div>}
    {!!fila.length&&<details open={aguardando>0}>
      <summary>Revisar convites ({fila.length})</summary>
      {fila.map(p=><form key={p.versao} className={s.item} action={f=>decidir(p,f)}>
        <div><b>{p.nome}</b> · {perfis[p.perfil]} · {p.clube}<br/><small>{p.email}</small></div>
        {p.status==="revisao"?<>
          {["fisioterapia","comissao"].includes(p.perfil)&&<label>Equipe autorizada<select name="equipe" required defaultValue=""><option value="">Selecionar equipe</option>
            {grupos.filter(x=>x.entidade===p.entidade).map(x=><option key={x.id} value={x.id}>{x.nome}</option>)}</select></label>}
          <label className={s.check}><input type="checkbox" name="conferi" value="sim" required/> Confirmei por outro canal a identidade, o pré-cadastro e a autorização para este perfil.</label>
          <button className="btn btn-sm" name="acao" value="aprovar" disabled={ocupado}>Liberar acesso</button>
        </>:<>
          <small>{p.status==="cancelado"?"Cancelado":vencido(p)?"Expirado":"Aguardando até "+prazo(p)+" (Brasília)"}</small>
          <label>Celular para novo link<input name="telefone" type="tel" maxLength={32} required/></label>
          <button className="btn btn-ghost btn-sm" name="acao" value="reemitir" disabled={ocupado}>Substituir link</button>
        </>}
        {p.status!=="cancelado"&&<button className="btn btn-ghost btn-sm" formNoValidate name="acao" value="cancelar" disabled={ocupado}>Cancelar convite</button>}
      </form>)}
    </details>}
  </section>;
}
