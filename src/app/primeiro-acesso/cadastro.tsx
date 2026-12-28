"use client";
import {useActionState,useEffect,useState} from "react";
import {completarConvite} from "@/server/actions/convites";
export function Cadastro(){
  const [codigo,setCodigo]=useState<string|null>(null);
  const [res,acao,aguarde]=useActionState(completarConvite,{erro:""});
  const [erro,setErro]=useState("");
  useEffect(()=>{
    const chave=location.hash.slice(1);
    if(chave){
      setCodigo(/^[a-f0-9-]{36}\.[\w-]{43}$/.test(chave)?chave:"");
      history.replaceState(history.state,"",location.pathname);
    } else setCodigo(atual=>atual??"");
  },[]);
  if(codigo===null)return <p>Conferindo o formato do convite…</p>;
  if(res.login)return <div className="stack" role="status">
    <h2>Pré-cadastro recebido</h2>
    <p>Seu login é <strong style={{overflowWrap:"anywhere"}}>{res.login}</strong>. Guarde esse endereço e confirme com a TI que foi você quem fez o cadastro.</p>
    <p>Após a liberação, entre com a senha que criou. O guia do seu setor fica em Primeiros passos.</p>
    <a href="/login" className="btn">Ir para o login</a>
  </div>;
  return <div className="stack">
    {!codigo?<p>Abra o link individual completo que a TI enviou. Se necessário, solicite um novo convite.</p>:
    <form className="stack" action={acao} onSubmit={e=>{
      const f=new FormData(e.currentTarget);
      const msg=String(f.get("senha")).trim().length<12?"Use pelo menos 12 caracteres.":f.get("senha")!==f.get("confirmacao")?"As senhas precisam ser iguais.":"";
      setErro(msg);
      if(msg)e.preventDefault();
    }}>
      <p>Confirme o celular informado ao clube. A TI confere sua identidade e autoriza o acesso ao setor.</p>
      <input type="hidden" name="codigo" value={codigo}/>
      <label>Celular com DDD<input type="tel" autoComplete="tel" name="telefone" required maxLength={32}/></label>
      <label>Crie sua senha<input type="password" name="senha" minLength={12} maxLength={128} autoComplete="new-password" required/></label>
      <small>Use pelo menos 12 caracteres. Sua senha é pessoal, inclusive em aparelho compartilhado.</small>
      <label>Repita a senha<input type="password" name="confirmacao" autoComplete="new-password" minLength={12} maxLength={128} required/></label>
      {(erro||res.erro)&&<p role="alert">{erro||res.erro}</p>}
      <button className="btn" disabled={aguarde}>{aguarde?"Enviando…":"Enviar pré-cadastro"}</button>
    </form>}
    <a href="/login">Já tenho acesso</a>
  </div>;
}
