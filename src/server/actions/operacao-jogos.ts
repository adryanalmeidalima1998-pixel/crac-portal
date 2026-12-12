"use server";
import { revalidatePath } from "next/cache";
import { exigirLogin } from "../auth";
import { abrirOperacao,atualizarTarefa,vincularDocumento,desvincularDocumento,orcarJogo,TarefaForm,ErroOperacao } from "../operacao-jogos";
import { z } from "zod";
export async function operacaoAction(_: {erro?:string;ok?:string}|null,f:FormData){
 const u=await exigirLogin();try{
  const d=Object.fromEntries(f);
  if(d.op==="abrir")await abrirOperacao(u,String(d.jogo));
  else if(d.op==="tarefa")await atualizarTarefa(u,TarefaForm.parse(d));
  else if(d.op==="vincular"){const v=z.object({jogo:z.string().uuid(),tipo:z.enum(["requisicao","pedido","titulo"]),numero:z.string().trim().min(1).max(100)}).parse(d);await vincularDocumento(u,v.jogo,v.tipo,v.numero);}
  else if(d.op==="desvincular") {if(d.confirmar!=="on")return {erro:"Confirme a retirada do vínculo."};await desvincularDocumento(u,String(d.jogo),String(d.vinculo));}
  else if(d.op==="orcar"){const x=z.object({jogo:z.string().uuid(),valor:z.union([z.literal(""),z.coerce.number().min(0).max(999999999999.99)]),justificativa:z.string().trim().min(5).max(1000)}).parse(d);await orcarJogo(u,x.jogo,x.valor===""?null:x.valor,x.justificativa);}
  else return {erro:"Operação inválida."};
 }catch(e){if(e instanceof ErroOperacao)return {erro:e.message};if(e instanceof z.ZodError)return {erro:e.issues[0]?.message??"Confira os campos."};throw e;}
 revalidatePath("/","layout");return {ok:"Registro atualizado."};
}
