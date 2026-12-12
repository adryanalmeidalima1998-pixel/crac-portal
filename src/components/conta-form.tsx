"use client";
import { useActionState,useState } from "react";
import { contaAction } from "@/server/actions/governanca";
type Dados=Record<string,string|boolean|null|undefined>;
export function ContaFormUI({conta,entidades}:{conta:Dados|null;entidades:{id:string;nome_curto:string}[]}){
 const [estado,act,pending]=useActionState(contaAction,null),[previa,setPrevia]=useState(false);
 const [v,setV]=useState<Dados>({...conta,saldo_inicial:conta?.saldo_validado?conta.saldo_inicial:""});
 const put=(k:string,val:string|boolean)=>{setV(a=>({...a,[k]:val}));setPrevia(false)};
 const campo=(k:string,label:string,t="text")=><label>{label}<input type={t} name={k} value={String(v[k]??"")} onChange={e=>put(k,e.target.value)}/></label>;
 const sel=(k:string,label:string,options:[string,string][]) => <label>{label}<select name={k} value={String(v[k]??"")} onChange={e=>put(k,e.target.value)}><option value="">Selecione</option>{options.map(([id,n])=><option key={id} value={id}>{n}</option>)}</select></label>;
 const check=(k:string,label:string)=><label className="small" style={{display:"flex",flexDirection:"row",gap:8}}><input type="checkbox" name={k} checked={!!v[k]} onChange={e=>put(k,e.target.checked)}/>{label}</label>;
 return <form action={act} className="stack" onSubmit={e=>{if(!previa){e.preventDefault();setPrevia(true)}}}><input type="hidden" name="id" value={String(conta?.id??"")}/>{estado?.erro&&<p className="alert alert-error">{estado.erro}</p>}{estado?.ok&&<p className="alert alert-success">{estado.ok}</p>}
 <div className="form-row">{sel("entidade_id","Entidade",entidades.map(e=>[e.id,e.nome_curto]))}{campo("nome","Identificação da conta")}{campo("banco","Banco")}{campo("codigo_banco","Código do banco")}</div>
 <div className="form-row">{campo("agencia","Agência")}{campo("agencia_digito","Dígito agência")}{campo("operacao","Operação")}{campo("numero_conta","Número da conta")}{campo("conta_digito","Dígito conta")}</div>
 <div className="form-row">{sel("tipo_conta","Tipo",[["corrente","Corrente"],["poupanca","Poupança"],["pagamento","Pagamento"],["outra","Outra"]])}{sel("finalidade","Finalidade",[["operacional","Operacional"],["fomento","Fomento"],["outra","Outra"]])}{campo("titular","Titular")}{campo("titular_documento","CPF/CNPJ titular")}</div>
 {campo("evidencia_titularidade","Referência ao documento de titularidade")}
 <div className="form-row">{campo("saldo_inicial","Saldo inicial (R$; ponto decimal)","text")}{campo("data_saldo_inicial","Data do saldo","date")}</div>
 {check("saldo_validado","Conferi saldo inicial e data")}{check("confirmar","Conferi identidade fiscal, titularidade e documento")}{check("ativa","Ativar conta confirmada")}
 {previa&&<div className="alert alert-info"><strong>Prévia para confirmação</strong><p>{entidades.find(e=>e.id===v.entidade_id)?.nome_curto??"Entidade pendente"} · {v.nome} · {v.banco} · {v.titular??"Titular pendente"}</p><p>Saldo {v.saldo_inicial||"não informado"} · {v.ativa?"Ativação solicitada":"Inativa"} · {v.confirmar?"Verificação declarada":"A conferir"}</p><p>Confira os campos acima com o documento original. Nenhum valor foi salvo ainda.</p></div>}
 <button className="btn" disabled={pending}>{pending?"Salvando...":previa?"Confirmar e salvar":"Revisar prévia"}</button></form>
}

import { previaContasAction } from "@/server/actions/governanca";
export function ImportarContas({entidades,contas}:{entidades:{id:string;nome_curto:string}[];contas:{id:string;entidade_id:string|null;ativo:boolean;nome:string}[]}){
 const [estado,act,pending]=useActionState(previaContasAction,null);
 return <div className="stack"><form action={act} className="stack"><label>Documento de dados bancários (Word)<input type="file" accept=".docx" name="documento" required/></label><button className="btn btn-sm" disabled={pending}>{pending?"Lendo...":"Carregar prévia privada"}</button></form>
 {estado&&!Array.isArray(estado)&&<p className="alert alert-error">{estado.erro}</p>}{Array.isArray(estado)&&estado.map((r,i)=><details key={r.entidade_id+":"+i} className="card stack" open><summary>{r.grupo} · {r.incompleta?"Dados incompletos":"Dados extraídos, aguarda conferência"}</summary><p className="small">{r.nome_empresarial} · {r.endereco} · CNPJ: {r.cnpj??"pendente"}. Confirme a entidade em Configurações. Banco/código e saldo precisam de conferência independente.</p><ContaFormUI entidades={entidades} conta={{id:(r.grupo==="CRAC Store"?contas.find(c=>c.entidade_id===r.entidade_id&&!c.ativo&&c.nome==="CRAC Store - conta pendente")?.id:undefined)??"",entidade_id:r.entidade_id,nome:r.nome,banco:r.banco,agencia:r.agencia,agencia_digito:r.agencia_digito,operacao:r.operacao,numero_conta:r.numero_conta,conta_digito:r.conta_digito,titular:r.nome_empresarial,titular_documento:r.cnpj,tipo_conta:"corrente",finalidade:"operacional",evidencia_titularidade:r.evidencia_titularidade,ativa:false,confirmar:false,saldo_validado:false,saldo_inicial:""}}/></details>)}</div>;
}
