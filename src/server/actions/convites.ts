"use server";
import { revalidatePath } from "next/cache";
import { exigirConfig } from "../auth";
import { decidir, emitir, solicitar } from "../convites";

export async function criarConvites(dados:unknown) {
  const u=await exigirConfig("usuarios");
  const resultado=await emitir(u,dados).catch(()=>null);
  if(resultado)revalidatePath("/usuarios");
  return resultado;
}
export async function gerirConvite(form:FormData) {
  const u=await exigirConfig("usuarios");
  const resultado=await decidir(u,Object.fromEntries(form)).catch(()=>null);
  if(resultado)revalidatePath("/usuarios");
  return resultado;
}
export async function completarConvite(_: {erro?:string;login?:string}, form:FormData) {
  const login=await solicitar(Object.fromEntries(form)).catch(()=>null);
  if(!login)return {erro:"Confira o link e o celular com DDD. Se já enviou, consulte a TI. Convites vencidos ou usados não podem ser reutilizados."};
  return {login};
}
