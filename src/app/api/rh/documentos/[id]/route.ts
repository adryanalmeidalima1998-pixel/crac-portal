import { usuarioAtual } from "@/server/auth";
import { documentoRH } from "@/server/rh";
import { podeRH } from "@/lib/rh";
export async function GET(_:Request,{params}:{params:Promise<{id:string}>}){
 const u=await usuarioAtual();if(!u||u.trocar_senha||!podeRH(u.perfil))return new Response("Sem acesso",{status:403});
 const d=await documentoRH(u,(await params).id);if(!d)return new Response("Arquivo não encontrado",{status:404});
 return new Response(new Uint8Array(d.arquivo),{headers:{"Content-Type":d.arquivo_mime,"Content-Disposition":"attachment; filename*=UTF-8''"+encodeURIComponent(d.arquivo_nome),"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
}
