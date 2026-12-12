"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { usuarioAtual } from "../auth";
import {
  CentroForm, DecisaoFormal, definirAcessoEntidade, EntidadeForm, ErroCadastro, importarContrapartes, NaturezaForm, ParceiroForm, resolverPendencia,
  salvarCentro, salvarEntidade, salvarNatureza, salvarParceiro,
} from "../cadastros";

export type Estado = { erro?: string; ok?: string } | null;

async function eu() {
  const u = await usuarioAtual();
  if (!u) throw new ErroCadastro("Sessão expirada. Entre de novo.");
  return u;
}
function mensagem(e: unknown) {
  if (e instanceof ErroCadastro) return e.message;
  console.error("[cadastros]", e);
  return "Não foi possível gravar. Tente de novo.";
}
const marcado = (form: FormData, k: string) => form.get(k) === "on" || form.get(k) === "true";

export async function salvarParceiroAction(_: Estado, form: FormData): Promise<Estado> {
  let id: string;
  try {
    const u = await eu();
    const parsed = ParceiroForm.safeParse({ ...Object.fromEntries(form), papeis: form.getAll("papeis"), ativo: form.has("id") && form.get("id") ? marcado(form, "ativo") : true });
    if (!parsed.success) return { erro: parsed.error.issues[0]?.message ?? "Confira os campos." };
    id = await salvarParceiro(u, parsed.data);
  } catch (e) {
    return { erro: mensagem(e) };
  }
  revalidatePath("/", "layout");
  const voltar = String(form.get("voltar") ?? "");
  redirect(voltar.startsWith("/financeiro/") ? voltar.replace("{id}", id) : `/financeiro/parceiros`);
}

export async function importarContrapartesAction(_: Estado): Promise<Estado> {
  try {
    const n = await importarContrapartes(await eu());
    revalidatePath("/", "layout");
    return { ok: n ? `${n} parceiros criados a partir dos lançamentos.` : "Nenhuma contraparte nova encontrada." };
  } catch (e) {
    return { erro: mensagem(e) };
  }
}

export async function salvarEntidadeAction(_: Estado, form: FormData): Promise<Estado> {
  try {
    const parsed = EntidadeForm.safeParse({ ...Object.fromEntries(form), ativa: marcado(form, "ativa"), confirmar: marcado(form,"confirmar") });
    if (!parsed.success) return { erro: parsed.error.issues[0]?.message ?? "Confira os campos." };
    await salvarEntidade(await eu(), parsed.data);
    revalidatePath("/", "layout");
    return { ok: "Entidade salva." };
  } catch (e) {
    return { erro: mensagem(e) };
  }
}

export async function acessoEntidadeAction(form: FormData) {
  const u = await eu();
  await definirAcessoEntidade(u, String(form.get("usuario_id")), String(form.get("entidade_id")), form.get("liberar") === "1");
  revalidatePath("/configuracoes/entidades");
}

export async function salvarCentroAction(_: Estado, form: FormData): Promise<Estado> {
  try {
    const parsed = CentroForm.safeParse({ ...Object.fromEntries(form), ativo: form.get("id") ? marcado(form, "ativo") : true });
    if (!parsed.success) return { erro: parsed.error.issues[0]?.message ?? "Confira os campos." };
    await salvarCentro(await eu(), parsed.data);
    revalidatePath("/", "layout");
    return { ok: "Centro de custo salvo." };
  } catch (e) {
    return { erro: mensagem(e) };
  }
}

export async function salvarNaturezaAction(_: Estado, form: FormData): Promise<Estado> {
  try {
    const parsed = NaturezaForm.safeParse({ ...Object.fromEntries(form), ativo: form.get("id") ? marcado(form, "ativo") : true });
    if (!parsed.success) return { erro: parsed.error.issues[0]?.message ?? "Confira os campos." };
    await salvarNatureza(await eu(), parsed.data);
    revalidatePath("/", "layout");
    return { ok: "Natureza salva." };
  } catch (e) {
    return { erro: mensagem(e) };
  }
}

export async function resolverPendenciaAction(_: Estado, form: FormData): Promise<Estado> {
  try {
    const formal=form.has("versao")?DecisaoFormal.safeParse(Object.fromEntries(form)):null;
    if(formal&&!formal.success)return {erro:formal.error.issues[0].message};
    await resolverPendencia(await eu(), String(form.get("chave")), String(form.get("resolucao") ?? ""),formal?.success?formal.data:undefined);
    revalidatePath("/", "layout");
    return { ok: "Decisão registrada." };
  } catch (e) {
    return { erro: mensagem(e) };
  }
}
