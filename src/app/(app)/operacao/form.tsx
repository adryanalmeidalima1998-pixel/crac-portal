"use client";
import { useActionState } from "react";
import { operacaoAction } from "@/server/actions/operacao-jogos";
export function FormOperacao({children,botao="Salvar"}:{children:React.ReactNode;botao?:string}){
 const [st,act,pendente]=useActionState(operacaoAction,null);
 return <form action={act} className="stack">{children}{st?.erro&&<p className="alert alert-error" role="alert">{st.erro}</p>}{st?.ok&&<p className="alert alert-success" role="status">{st.ok}</p>}<button className="btn btn-sm" disabled={pendente}>{pendente?"Registrando...":botao}</button></form>;
}
