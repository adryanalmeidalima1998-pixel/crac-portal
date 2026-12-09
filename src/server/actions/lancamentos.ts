"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { exigirEdicao } from "../auth";
import { darBaixa, excluir, LancamentoForm, salvar } from "../finance/lancamentos";

export type EstadoForm = { erro?: string } | null;

export async function salvarLancamentoAction(_: EstadoForm, form: FormData): Promise<EstadoForm> {
  const u = await exigirEdicao();
  const parsed = LancamentoForm.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { erro: parsed.error.issues[0]?.message ?? "Confira os campos." };
  const id = String(form.get("id") ?? "") || null;
  await salvar(u, id, parsed.data);
  revalidatePath("/", "layout");
  redirect(String(form.get("voltar") || "/lancamentos"));
}

export async function baixaAction(form: FormData) {
  const u = await exigirEdicao();
  await darBaixa(u, String(form.get("id")), String(form.get("pagamento")));
  revalidatePath("/", "layout");
}

export async function excluirLancamentoAction(form: FormData) {
  const u = await exigirEdicao();
  await excluir(u, String(form.get("id")));
  revalidatePath("/", "layout");
  redirect(String(form.get("voltar") || "/lancamentos"));
}
