"use server";
import { exigirArea } from "@/server/auth";
import { importar, Restricao, servir } from "@/server/nutricao/semana";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { limite } from "@/lib/nutricao/semana";
import { createHash } from "node:crypto";
export async function receber(f: FormData) {
  const u = await exigirArea("nutricao", "editar");
  const arq = f.get("lote");
  if (u.perfil !== "admin" || !(arq instanceof File) || arq.size > limite)
    return { erro: "Arquivo inválido ou sem acesso." };
  const raw = await arq.text();
  const digest = f.get("digest");
  if (digest && createHash("sha256").update(raw).digest("hex") !== digest)
    return { erro: "O documento mudou. Confira novamente." };
  try {
    const resumo = await importar(u, raw, !!digest);
    if (digest) revalidatePath("/", "layout");
    return { resumo, salvo: !!digest };
  } catch (e) {
    return {
      erro:
        e instanceof Restricao
          ? e.message
          : "Não foi possível validar o lote. Confira o formato e as datas.",
    };
  }
}
export async function entrega(f: FormData) {
  const u = await exigirArea("nutricao", "editar");
  try {
    await servir(u, String(f.get("chave")), f.get("operacao") === "servir");
  } catch {
    redirect("/nutricao/semana?falha=1");
  }
  revalidatePath("/nutricao/semana");
}
