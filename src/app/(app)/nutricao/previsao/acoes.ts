"use server";
import { exigirArea } from "@/server/auth";
import {
  salvarReferencias,
  solicitarPrevisao,
} from "@/server/nutricao/previsao";
import { ErroNutricao } from "@/server/nutricao/comum";
import { ErroCompras } from "@/server/compras/requisicoes";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
export async function salvar(valor: unknown) {
  const u = await exigirArea("nutricao", "editar");
  try {
    await salvarReferencias(u, valor);
    revalidatePath("/nutricao/previsao");
    return "Referências salvas para a equipe.";
  } catch {
    return "Confira as porções, os vínculos e a permissão de edição.";
  }
}
export async function requisitar(valor: unknown) {
  const u = await exigirArea("nutricao", "editar");
  let id;
  try {
    id = await solicitarPrevisao(u, valor);
  } catch (e) {
    return e instanceof ErroCompras || e instanceof ErroNutricao
      ? e.message
      : "Confira as quantidades e atualize os dados antes de criar o rascunho.";
  }
  revalidatePath("/nutricao");
  redirect("/compras/requisicoes/" + id);
}
