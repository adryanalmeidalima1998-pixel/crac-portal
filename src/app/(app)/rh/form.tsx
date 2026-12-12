"use client";
import { useActionState } from "react";
import { rhAction } from "@/server/actions/rh";
export function RHForm({op,children,botao="Salvar"}:{op:string;children:React.ReactNode;botao?:string}){
 const [st,act,pendente]=useActionState(rhAction,null);
 return <form action={act} className="stack"><input type="hidden" name="op" value={op}/>{children}{st?.erro&&<p className="alert alert-error" role="alert">{st.erro}</p>}{st?.ok&&<p className="alert alert-success" role="status">{st.ok}</p>}<button className="btn btn-sm" disabled={pendente}>{pendente?"Salvando...":botao}</button></form>;
}
