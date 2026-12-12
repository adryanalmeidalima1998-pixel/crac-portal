"use server";
import { revalidatePath } from "next/cache";
import { exigirLogin } from "../auth";
import { z } from "zod";
import { ErroRH } from "../rh";
import * as c from "../comunicacao";
export async function comunicacaoAction(_: {erro?:string;ok?:string}|null,f:FormData){
 const u=await exigirLogin();try{const d=Object.fromEntries(f);if(d.op==="salvar")await c.salvarConteudo(u,c.ConteudoForm.parse(d));else if(d.op==="status")await c.moverConteudo(u,c.StatusForm.parse({...d,entregar:d.entregar==="on"}));else if(d.op==="anexo")await c.anexarConteudo(u,String(d.id),f.get("arquivo"));else return {erro:"Operação inválida."};}
 catch(e){if(e instanceof c.ErroComunicacao||e instanceof ErroRH)return {erro:e.message};if(e instanceof z.ZodError)return {erro:"Confira os campos: "+(e.issues[0]?.path.join(".")??"")};throw e;}
 revalidatePath("/","layout");return {ok:"Registro salvo no calendário."};
}
