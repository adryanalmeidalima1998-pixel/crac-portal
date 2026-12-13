import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { usuarioAtual,registrar } from "@/server/auth";
import { hojeBR } from "@/lib/periodo";
import { inicioSemana } from "@/lib/futebol/programacao-semanal";
import { programacaoSemanal } from "@/server/futebol/programacao-semanal";
import { gerarPdfProgramacao } from "@/lib/futebol/programacao-pdf";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function GET(req:Request){
 const u=await usuarioAtual();if(!u||u.trocar_senha)return new Response("Sem acesso",{status:403});
 const inicio=inicioSemana(new URL(req.url).searchParams.get("inicio"),hojeBR().iso);
 const d=await programacaoSemanal(u,inicio);if(!d)return new Response("Equipe indisponível",{status:404});
 const logo=await readFile(join(process.cwd(),"public/brand/crac-escudo-256.png")).then(b=>"data:image/png;base64,"+b.toString("base64")).catch(()=>undefined);
 const doc=gerarPdfProgramacao(d.dias,logo);
 await registrar(u.id,"futebol.programacao.exportar",d.equipe.id,{inicio}).catch(()=>{});
 return new Response(doc.output("arraybuffer"),{headers:{"Content-Type":"application/pdf","Content-Disposition":'attachment; filename="CRAC-programacao-'+inicio+'.pdf"',"Cache-Control":"private, no-store"}});
}
