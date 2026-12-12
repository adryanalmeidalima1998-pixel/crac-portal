import { usuarioAtual } from "@/server/auth";
import { arquivoConteudo } from "@/server/comunicacao";
import { podeComunicacao } from "@/lib/comunicacao";
export async function GET(_:Request,{params}:{params:Promise<{id:string}>}){
 const u=await usuarioAtual();if(!u||u.trocar_senha||!podeComunicacao(u.perfil))return new Response("Sem acesso",{status:403});const a=await arquivoConteudo(u,(await params).id);if(!a)return new Response("Não encontrado",{status:404});
 return new Response(new Uint8Array(a.arquivo),{headers:{"Content-Type":a.mime,"Content-Disposition":"attachment; filename*=UTF-8''"+encodeURIComponent(a.nome),"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
}
