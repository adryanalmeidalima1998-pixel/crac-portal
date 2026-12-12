"use server";
import { usuarioAtual } from "../auth";
import { consultarInteligencia,type RespostaInteligencia } from "../inteligencia";
import { EntradaAssistente,type Entrada } from "@/lib/assistente/parametros";
import { modeloAtivo,reservarChamada,registrarEvento,avaliarEvento } from "../assistente/aprendizado";
export async function perguntarAssistente(d:Entrada):Promise<RespostaInteligencia>{
 const u=await usuarioAtual();if(!u||u.trocar_senha)return {mensagem:"Entre no portal com sua conta e senha atualizadas.",secoes:[],resultado:"bloqueado"};
 const p=EntradaAssistente.safeParse(d);if(!p.success)return {mensagem:"Digite uma solicitação válida de 3 a 400 caracteres.",secoes:[],resultado:"desconhecido"};
 const t=performance.now();let versao="indisponivel";let r:RespostaInteligencia;
 try{
  if(!await reservarChamada(u))return {mensagem:"Limite de solicitações deste minuto atingido. Aguarde um instante.",secoes:[],resultado:"bloqueado"};
  const m=await modeloAtivo();versao=m.versao;r=await consultarInteligencia(u,p.data,m);
 }catch{r={mensagem:"Não foi possível consultar a fonte agora. Nenhum dado foi alterado.",secoes:[],resultado:"erro"};}
 try{r.evento=await registrarEvento(u,versao,r,performance.now()-t);}catch{/* Sem registrar conteúdo sensível em fallback. */}
 return {...r,versao};
}
export async function mensagemInteligencia(_:RespostaInteligencia|null,f:FormData):Promise<RespostaInteligencia>{return perguntarAssistente({pergunta:String(f.get("pergunta")??"")});}

export async function feedbackAssistente(id:string,feedback:string){const u=await usuarioAtual();if(!u||u.trocar_senha)return false;try{return await avaliarEvento(u,id,feedback);}catch{return false;}}
