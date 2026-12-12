"use server";
import { exigirLogin } from "../auth";
import { consultarInteligencia,type RespostaInteligencia } from "../inteligencia";
export async function mensagemInteligencia(_:RespostaInteligencia|null,f:FormData):Promise<RespostaInteligencia>{
 const u=await exigirLogin();if(u.trocar_senha)return {mensagem:"Atualize sua senha antes de consultar.",secoes:[]};
 try{return await consultarInteligencia(u,String(f.get("pergunta")??""));}catch(e){console.error("[inteligencia]",e instanceof Error?e.message:"erro");return {mensagem:"Não foi possível consultar as fontes agora. Tente novamente.",secoes:[]};}
}
