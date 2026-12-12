"use client";
import { useActionState } from "react";
import { aprendizadoAction } from "@/server/actions/aprendizado";
export function FormAprendizado({children,botao="Salvar"}:{children:React.ReactNode;botao?:string}){const [r,a,p]=useActionState(aprendizadoAction,null);return <form className="stack" action={a}>{children}{r?.erro&&<p className="alert alert-error" role="alert">{r.erro}</p>}{r?.ok&&<p className="alert alert-success" role="status">{r.ok}</p>}<button className="btn btn-sm" disabled={p}>{p?"Salvando...":botao}</button></form>}
