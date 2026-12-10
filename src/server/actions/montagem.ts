"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { usuarioAtual } from "../auth";
import { arquivarMontagem, criarMontagem, ErroMontagem, salvarMontagem, type MontagemEntrada } from "../futebol/montagem";

export type Estado = { erro?: string; ok?: string; versao?: number } | null;
const msg = (e: unknown) => {
  if (e instanceof ErroMontagem) return e.message;
  if (e && typeof e === "object" && "issues" in e) return (e as { issues: { message: string }[] }).issues[0]?.message ?? "Confira os valores.";
  console.error("[montagem]", e);
  return "Não foi possível salvar. Tente de novo.";
};

/** Salva o cenário inteiro (o editor manda tudo em JSON). */
export async function salvarMontagemAction(_: Estado, f: FormData): Promise<Estado> {
  const u = await usuarioAtual();
  if (!u) return { erro: "Sessão expirada. Entre de novo." };
  try {
    const id = String(f.get("id") ?? "");
    const r = await salvarMontagem(u, id, Number(f.get("versao")), JSON.parse(String(f.get("dados") ?? "{}")) as MontagemEntrada);
    revalidatePath("/futebol/montagem");
    revalidatePath(`/futebol/montagem/${id}`);
    return { ok: "Cenário salvo.", versao: r.versao };
  } catch (e) {
    return { erro: msg(e) };
  }
}

export async function criarMontagemAction(_: Estado, f: FormData): Promise<Estado> {
  const u = await usuarioAtual();
  if (!u) return { erro: "Sessão expirada. Entre de novo." };
  let id: string;
  try {
    id = await criarMontagem(u, { nome: String(f.get("nome") ?? ""), temporada: Number(f.get("temporada")) || null, copiar_de: String(f.get("copiar_de") ?? "") || null, chave_envio: String(f.get("chave_envio") ?? "") });
  } catch (e) {
    return { erro: msg(e) };
  }
  revalidatePath("/futebol/montagem");
  redirect(`/futebol/montagem/${id}`);
}

export async function arquivarMontagemAction(_: Estado, f: FormData): Promise<Estado> {
  const u = await usuarioAtual();
  if (!u) return { erro: "Sessão expirada. Entre de novo." };
  try {
    await arquivarMontagem(u, String(f.get("id") ?? ""), f.get("arquivar") === "1");
    revalidatePath("/futebol/montagem");
    return { ok: f.get("arquivar") === "1" ? "Cenário arquivado." : "Cenário reaberto." };
  } catch (e) {
    return { erro: msg(e) };
  }
}
