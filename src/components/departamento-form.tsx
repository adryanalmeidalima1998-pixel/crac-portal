"use client";
import { useActionState } from "react";
import { mapaDepartamentoAction } from "@/server/actions/governanca";
export function DepartamentoForm({centro,departamentos}:{centro:string;departamentos:{id:string;nome:string;codigo:string}[]}){
 const [s,act,p]=useActionState(mapaDepartamentoAction,null);
 return <form action={act} className="stack"><input type="hidden" name="centro" value={centro}/><div className="form-row"><label>Departamento<select required name="departamento"><option value="">Selecione</option>{departamentos.map(d=><option key={d.id} value={d.id}>{d.codigo} · {d.nome}</option>)}</select></label><label>Vigência<input type="date" name="inicio" required/></label><label>Motivo<input name="motivo" required minLength={5}/></label></div>{s?.erro&&<p className="alert alert-error">{s.erro}</p>}{s?.ok&&<p className="alert alert-success">{s.ok}</p>}<button className="btn btn-sm" disabled={p}>Registrar mapeamento prospectivo</button></form>;
}
