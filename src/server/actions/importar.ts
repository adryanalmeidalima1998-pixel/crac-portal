"use server";
import { exigirLegado } from "../finance/escopo-legado";
import { revalidatePath } from "next/cache";
import { ZodError } from "zod";
import { exigirEdicao } from "../auth";
import { DuplicadaError, desfazerImportacao, gravarImportacao, type ImportacaoInput } from "../finance/importar";

export type RespostaImportacao = { ok: true; id: string; lancamentos: number } | { ok: false; erro: string; duplicada?: boolean };

export async function importarAction(payload: ImportacaoInput): Promise<RespostaImportacao> {
  try {
    const u = await exigirEdicao(); await exigirLegado(u);
    const r = await gravarImportacao(u, payload);
    revalidatePath("/", "layout");
    return { ok: true, ...r };
  } catch (e) {
    if (e instanceof DuplicadaError) return { ok: false, erro: e.message, duplicada: true };
    if (e instanceof ZodError) return { ok: false, erro: `Dados inválidos na planilha (${e.issues[0]?.path.join(".")}: ${e.issues[0]?.message}).` };
    console.error("[importar]", e);
    return { ok: false, erro: e instanceof Error && /Sessão|perfil/.test(e.message) ? e.message : "Não foi possível gravar. Tente de novo." };
  }
}

export async function desfazerAction(form: FormData) {
  const u = await exigirEdicao(); await exigirLegado(u);
  await desfazerImportacao(u, String(form.get("id") ?? ""));
  revalidatePath("/", "layout");
}

export type RespostaFolha = { ok: true; id: string; meses: number; plano: number; abas: number } | { ok: false; erro: string };

export async function importarFolhaAction(payload: import("../folha/importar").ImportacaoFolhaInput): Promise<RespostaFolha> {
  try {
    const u = await exigirEdicao(); await exigirLegado(u);
    const { gravarFolha } = await import("../folha/importar");
    const r = await gravarFolha(u, payload);
    revalidatePath("/", "layout");
    return { ok: true, ...r };
  } catch (e) {
    if (e instanceof ZodError) return { ok: false, erro: `Dados inválidos (${e.issues[0]?.path.join(".")}: ${e.issues[0]?.message}).` };
    console.error("[importar folha]", e);
    return { ok: false, erro: e instanceof Error && /Sessão|perfil|Nada|mantidos no portal/.test(e.message) ? e.message : "Não foi possível gravar. Tente de novo." };
  }
}
