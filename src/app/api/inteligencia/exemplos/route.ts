import { usuarioAtual } from "@/server/auth";
import { exemplosAprovados } from "@/server/assistente/aprendizado";
export async function GET(){
 const u=await usuarioAtual();if(!u||u.perfil!=="admin"||u.trocar_senha)return new Response("Não encontrado.",{status:404});
 const exemplos=await exemplosAprovados(u);return new Response(JSON.stringify(exemplos,null,2),{headers:{"Content-Type":"application/json; charset=utf-8","Content-Disposition":'attachment; filename="exemplos-assistente-crac.json"',"Cache-Control":"private, no-store"}});
}
