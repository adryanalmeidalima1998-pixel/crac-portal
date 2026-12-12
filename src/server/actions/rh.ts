"use server";
import { revalidatePath } from "next/cache";
import { exigirLogin } from "../auth";
import * as rh from "../rh";
import * as a from "../alojamento";
import { z } from "zod";
import { podeRH } from "@/lib/rh";
export async function rhAction(_: {erro?:string;ok?:string}|null,f:FormData){
 const u=await exigirLogin();if(!podeRH(u.perfil))return {erro:"Sem acesso."};
 try{const d=Object.fromEntries(f);
 switch(d.op){
 case "parametros":await rh.configurarRH(u,String(d.entidade),Number(d.dias));break;
 case "colaborador":await rh.cadastrarColaborador(u,rh.ColaboradorForm.parse(d));break;
 case "vinculo":await rh.criarVinculo(u,rh.VinculoForm.parse(d));break;
 case "encerrar":await rh.encerrarVinculo(u,String(d.id),String(d.fim));break;
 case "documento":await rh.registrarDocumento(u,rh.DocumentoForm.parse(d),f.get("arquivo"));break;
 case "escala":await rh.criarEscala(u,rh.EscalaForm.parse(d));break;
 case "escala_status":await rh.situacaoEscala(u,String(d.id),String(d.situacao));break;
 case "quarto":await a.criarQuarto(u,a.QuartoForm.parse(d));break;
 case "capacidade":await a.capacidadeQuarto(u,String(d.id),Number(d.capacidade),d.ativo==="on");break;
 case "ocupacao":await a.ocupar(u,a.OcupacaoForm.parse(d));break;
 case "saida":await a.mudarOcupacao(u,String(d.id),String(d.fim),d.quarto?String(d.quarto):null,String(d.motivo));break;
 default:return {erro:"Operação inválida."};
 }
 }catch(e){if(e instanceof rh.ErroRH)return {erro:e.message};if(e instanceof z.ZodError)return {erro:"Confira os campos: "+(e.issues[0]?.path.join(".")??"")};if((e as {code?:string}).code==="23505")return {erro:"Registro duplicado. Confira o cadastro."};throw e;}
 revalidatePath("/","layout");return {ok:"Registro salvo."};
}
