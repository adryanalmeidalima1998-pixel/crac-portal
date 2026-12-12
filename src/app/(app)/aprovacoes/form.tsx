"use client";
import { useActionState,useState } from "react";
import { decisaoCentralAction } from "@/server/actions/central-decisoes";
import { ACOES_DECISAO,ROTULOS_DECISAO,type TipoDecisao } from "@/lib/central-decisoes";
export function FormDecisao({tipo,id}:{tipo:TipoDecisao;id:string}){
 const [acao,setAcao]=useState<string>(ACOES_DECISAO[tipo][0]);
 const [st,act,pendente]=useActionState(decisaoCentralAction,null);
 if(st?.ok) return <p className="alert alert-success" role="status">{st.ok}</p>;
 const pede=!["aprovar","autorizar"].includes(acao);
 return <details><summary className="btn btn-ghost btn-sm">Registrar decisão</summary><form action={act} className="stack" style={{marginTop:10}}>
 <input type="hidden" name="tipo" value={tipo}/><input type="hidden" name="id" value={id}/>
 <label>Decisão<select name="acao" value={acao} onChange={e=>setAcao(e.target.value)}>{ACOES_DECISAO[tipo].map(a=><option key={a} value={a}>{ROTULOS_DECISAO[a]}</option>)}</select></label>
 <label>{pede?"Motivo / decisão tomada":"Observação (opcional)"}<textarea name="motivo" rows={3} minLength={pede?5:undefined} required={pede} maxLength={tipo==="inventario"?500:1000}/></label>
 <label style={{display:"flex",alignItems:"center",gap:8}}><input style={{width:"auto"}} type="checkbox" name="conferido" required/> Conferi o documento e confirmo esta decisão.</label>
 {st?.erro&&<p className="alert alert-error" role="alert">{st.erro}</p>}
 <button className="btn btn-sm" disabled={pendente}>{pendente?"Registrando...":"Confirmar "+ROTULOS_DECISAO[acao].toLowerCase()}</button></form></details>;
}
