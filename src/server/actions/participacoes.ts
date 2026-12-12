"use server";
import {revalidatePath} from "next/cache";
import {usuarioAtual} from "../auth";
import {salvarParticipantes,salvarPorcoes,ErroRegistroAtleta} from "../futebol/participacoes";
export async function participacaoAction(_: {erro?:string;ok?:string}|null,f:FormData){
 const u=await usuarioAtual();if(!u||u.trocar_senha)return {erro:"Sessão expirada."};
 try{
  const op=f.get("op"),id=String(f.get("id")??"");
  if(op==="jogo"){
   const linhas=[...f.entries()].filter(([k,v])=>/^situacao_\d+$/.test(k)&&v!=="").map(([k,v])=>{const aid=k.slice(9),num=(k:string)=>{const x=String(f.get(k+aid)??"").trim();return x===""?null:Number(x)};return {atleta_id:Number(aid),situacao:String(v),minutos:num("minutos_")??(String(v).includes("nao_")?0:NaN),gols:num("gols_"),assistencias:num("assistencias_")}});
   await salvarParticipantes(u,id,linhas as Parameters<typeof salvarParticipantes>[2]);
  }else if(op==="refeicao"){
   const linhas=[...f.entries()].filter(([k,v])=>/^porcoes_\d+$/.test(k)&&v!=="").map(([k,v])=>({atleta_id:Number(k.slice(8)),porcoes:Number(v)}));
   await salvarPorcoes(u,id,linhas);
  }else return {erro:"Operação inválida."};
  revalidatePath("/","layout");return {ok:"Registros salvos e vinculados aos atletas."};
 }catch(e){return {erro:e instanceof ErroRegistroAtleta?e.message:"Não foi possível salvar. Confira os registros."};}
}
