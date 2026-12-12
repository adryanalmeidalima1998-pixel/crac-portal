"use server";
import { revalidatePath } from "next/cache";
import { usuarioAtual } from "../auth";
import { publicarModelo,proporExemplo,revisarEvento,revisarExemplo } from "../assistente/aprendizado";
export async function aprendizadoAction(_: {erro?:string;ok?:string}|null,f:FormData){
 const u=await usuarioAtual();if(!u||u.perfil!=="admin"||u.trocar_senha)return {erro:"Sem permissão."};
 try{
  const op=f.get("op"),v=(n:string)=>String(f.get(n)??"");
  if(op==="propor")await proporExemplo(u,v("texto"),v("intencao"),f.get("confirmar")==="on");
  else if(op==="revisar_exemplo")await revisarExemplo(u,v("id"),v("estado"));
  else if(op==="revisar_evento")await revisarEvento(u,v("id"),v("avaliacao"),v("correcao"));
  else if(op==="publicar")await publicarModelo(u,v("versao"),f.get("confirmar")==="on");
  else return {erro:"Operação inválida."};
  revalidatePath("/inteligencia/aprendizado");return {ok:"Registro atualizado."};
 }catch(e){return {erro:e instanceof Error&&/(Sem permissão|Confirme|Informe|Revise|não encontrado|Revisão inválida)/.test(e.message)?e.message:"Não foi possível atualizar."};}
}
