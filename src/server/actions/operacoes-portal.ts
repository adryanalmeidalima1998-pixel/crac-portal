"use server";
import { revalidatePath } from "next/cache";
import { exigirLogin } from "../auth";
import { gravarRH } from "../rh";
import { gravarPauta } from "../pautas";
import { gravarVenda } from "../vendas";
import { falha } from "../rotinas";
export async function gravar(
  area: "rh" | "comunicacao" | "vendas",
  op: string,
  f: FormData,
) {
  const u = await exigirLogin();
  try {
    if (area === "rh") await gravarRH(u, op, f);
    else if (area === "comunicacao") await gravarPauta(u, op, f);
    else if (area === "vendas") await gravarVenda(u, op, f);
    else return "Área inválida.";
  } catch (e) {
    return falha(e);
  }
  revalidatePath("/", "layout");
  return "Registrado.";
}
