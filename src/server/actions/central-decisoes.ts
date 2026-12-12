"use server";
import { revalidatePath } from "next/cache";
import { exigirLogin } from "../auth";
import { decidirCentral, ErroCentral } from "../central-decisoes";
import { ErroCompras } from "../compras/requisicoes";
import { ErroContrato } from "../juridico/contratos";
import { ErroEstoque } from "../estoque";
import { ErroCadastro } from "../cadastros";
import { podeCentral, type TipoDecisao } from "@/lib/central-decisoes";
export async function decisaoCentralAction(_: {erro?:string;ok?:string}|null,f:FormData) {
  const u=await exigirLogin();
  if(!podeCentral(u.perfil)) return {erro:"Sem acesso à central."};
  if(f.get("conferido")!=="on") return {erro:"Confirme que conferiu o documento."};
  try { await decidirCentral(u,String(f.get("tipo")) as TipoDecisao,String(f.get("id")),String(f.get("acao")),String(f.get("motivo")??"")); }
  catch(e){ if(e instanceof ErroCentral || e instanceof ErroCompras || e instanceof ErroContrato || e instanceof ErroEstoque || e instanceof ErroCadastro) return {erro:e.message}; throw e; }
  revalidatePath("/","layout");
  return {ok:"Decisão registrada no documento de origem."};
}
