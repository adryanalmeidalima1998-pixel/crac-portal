"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { usuarioAtual } from "../auth";
import { EntradaProgramacao } from "@/lib/futebol/programacao-semanal";
import { salvarProgramacao,cancelarProgramacao } from "../futebol/programacao-semanal";
import { ErroFutebol } from "../futebol/elenco";

export type EstadoProgramacao={ok?:string;erro?:string}|null;
export async function salvarAtividade(_:EstadoProgramacao,f:FormData):Promise<EstadoProgramacao>{
 try{
  const u=await usuarioAtual();if(!u||u.trocar_senha)return {erro:"Sessão inválida."};
  if(f.get("acao")==="cancelar"){const d=z.object({id:z.string().uuid(),versao:z.coerce.number().int().min(1)}).parse(Object.fromEntries(f));await cancelarProgramacao(u,d.id,d.versao);}
  else {const d=EntradaProgramacao.safeParse({...Object.fromEntries(f),datas:f.getAll("datas")});if(!d.success)return {erro:d.error.issues[0].message};await salvarProgramacao(u,d.data);}
  revalidatePath("/futebol/programacao");revalidatePath("/");
  return {ok:f.get("acao")==="cancelar"?"Atividade removida da programação.":"Programação atualizada para todas as áreas."};
 }catch(e){return {erro:e instanceof ErroFutebol?e.message:"Não foi possível salvar. Confira os dados e tente novamente."};}
}
