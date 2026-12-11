"use server";
import { exigirLogin } from "../auth";
import { atualizarPerfil } from "../perfil-atleta";
import { falha } from "../rotinas";
import { revalidatePath } from "next/cache";
export async function salvarPerfil(id: number, mes: string, f: FormData) {
  const u = await exigirLogin();
  try {
    await atualizarPerfil(u, id, mes, f);
  } catch (e) {
    return falha(e);
  }
  revalidatePath("/atletas/" + id);
  return "Registro atualizado.";
}
