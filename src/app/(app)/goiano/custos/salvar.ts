"use server";
import { exigirLogin } from "@/server/auth";
import { gravarEstudo } from "@/server/estudo-goiano";
import { revalidatePath } from "next/cache";
export async function salvar(entrada: unknown) {
  const e = await gravarEstudo(await exigirLogin(), entrada);
  if (!e) {
    revalidatePath("/goiano/custos");
    revalidatePath("/");
    revalidatePath("/goiano");
  }
  return e;
}
