"use client";
import { useActionState,useState } from "react";
import { comunicacaoAction } from "@/server/actions/comunicacao";
import { PROXIMOS,STATUS_CONTEUDO,type StatusConteudo } from "@/lib/comunicacao";
export function ComForm({op,children,botao="Salvar"}:{op:string;children:React.ReactNode;botao?:string}){
 const [st,act,p]=useActionState(comunicacaoAction,null);
 return <form action={act} className="stack"><input type="hidden" name="op" value={op}/>{children}{st?.erro&&<p className="alert alert-error" role="alert">{st.erro}</p>}{st?.ok&&<p className="alert alert-success" role="status">{st.ok}</p>}<button className="btn btn-sm" disabled={p}>{p?"Salvando...":botao}</button></form>;
}
export function FluxoConteudo({id,status,temContrapartida,agora}:{id:string;status:StatusConteudo;temContrapartida:boolean;agora:string}){
 const [prox,setProx]=useState<StatusConteudo>(PROXIMOS[status][0]??status);
 if(!PROXIMOS[status].length)return null;
 return <ComForm op="status" botao="Confirmar etapa"><input type="hidden" name="id" value={id}/><label>Próxima etapa<select name="status" value={prox} onChange={e=>setProx(e.target.value as StatusConteudo)}>{PROXIMOS[status].map(x=><option key={x} value={x}>{STATUS_CONTEUDO[x]}</option>)}</select></label><label>Observação / motivo<textarea name="observacao" maxLength={1500} rows={2}/></label>
 {prox==="publicado"?<><label>Publicado em<input type="datetime-local" name="publicado" required defaultValue={agora} max={agora}/></label><label>Link ou comprovante da publicação<input name="evidencia" required minLength={3} maxLength={500}/></label>{temContrapartida&&<label style={{display:"flex",gap:8}}><input style={{width:"auto"}} name="entregar" type="checkbox"/> Confirmo que esta publicação conclui toda a contrapartida contratada.</label>}</>:<><input type="hidden" name="publicado" value=""/><input type="hidden" name="evidencia" value=""/></>}</ComForm>;
}
