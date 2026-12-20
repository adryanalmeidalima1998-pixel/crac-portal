"use server";
import { exigirLogin } from "@/server/auth";
import { salvarPlano } from "@/server/previsao";
import { revalidatePath } from "next/cache";
export async function revisar(entrada: unknown) {
  const u = await exigirLogin();
  const erro = await salvarPlano(u, entrada);
  if (!erro) {
    revalidatePath("/goiano");
    revalidatePath("/");
    revalidatePath("/financeiro", "layout");
  }
  return erro;
}
