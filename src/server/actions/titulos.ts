"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { usuarioAtual } from "../auth";
import {
  AlterarTitulo, alterarTitulo, baixarParcela, cancelarTitulo, criarTitulo, ErroFinanceiro, estornarBaixa, NovaBaixa, NovoTitulo,
} from "../finance/titulos";

export type Estado = { erro?: string; ok?: string } | null;

const numeroBR = (v: FormDataEntryValue | null) => {
  const s = String(v ?? "").trim();
  if (!s) return "";
  // Aceita 1.234,56 e 1234.56.
  return s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s;
};

async function eu() {
  const u = await usuarioAtual();
  if (!u) throw new ErroFinanceiro("Sessão expirada. Entre de novo.");
  return u;
}

function mensagem(e: unknown) {
  if (e instanceof ErroFinanceiro) return e.message;
  console.error("[titulos]", e);
  return "Não foi possível gravar. Tente de novo.";
}

export async function criarTituloAction(_: Estado, form: FormData): Promise<Estado> {
  let destino: string;
  try {
    const u = await eu();
    const qtd = Number(form.get("parcelas_qtd") ?? 0);
    const parcelas = Array.from({ length: Math.min(Math.max(qtd, 0), 360) }, (_, i) => ({
      vencimento: String(form.get(`parcela_${i}_vencimento`) ?? ""),
      valor: numeroBR(form.get(`parcela_${i}_valor`)),
    }));
    const parsed = NovoTitulo.safeParse({ ...Object.fromEntries(form), valor_total: numeroBR(form.get("valor_total")), parcelas });
    if (!parsed.success) return { erro: parsed.error.issues[0]?.message ?? "Confira os campos." };
    const r = await criarTitulo(u, parsed.data);
    destino = `/financeiro/titulos/${r.id}${r.repetido ? "" : "?criado=1"}`;
  } catch (e) {
    return { erro: mensagem(e) };
  }
  revalidatePath("/", "layout");
  redirect(destino);
}

export async function alterarTituloAction(_: Estado, form: FormData): Promise<Estado> {
  try {
    const u = await eu();
    const parsed = AlterarTitulo.safeParse(Object.fromEntries(form));
    if (!parsed.success) return { erro: parsed.error.issues[0]?.message ?? "Confira os campos." };
    await alterarTitulo(u, parsed.data);
  } catch (e) {
    return { erro: mensagem(e) };
  }
  revalidatePath("/", "layout");
  return { ok: "Alterações salvas." };
}

export async function baixarAction(_: Estado, form: FormData): Promise<Estado> {
  let destino: string;
  try {
    const u = await eu();
    const parsed = NovaBaixa.safeParse({
      ...Object.fromEntries(form),
      valor: numeroBR(form.get("valor")), juros: numeroBR(form.get("juros")) || 0, multa: numeroBR(form.get("multa")) || 0,
      desconto: numeroBR(form.get("desconto")) || 0,
    });
    if (!parsed.success) return { erro: parsed.error.issues[0]?.message ?? "Confira os campos." };
    const r = await baixarParcela(u, parsed.data);
    destino = `/financeiro/titulos/${r.titulo_id}?ok=${r.repetido ? "baixa-repetida" : "baixa"}`;
  } catch (e) {
    return { erro: mensagem(e) };
  }
  revalidatePath("/", "layout");
  redirect(destino);
}

export async function estornarAction(_: Estado, form: FormData): Promise<Estado> {
  let titulo: string;
  try {
    const u = await eu();
    titulo = await estornarBaixa(u, String(form.get("baixa_id") ?? ""), String(form.get("motivo") ?? ""));
  } catch (e) {
    return { erro: mensagem(e) };
  }
  revalidatePath("/", "layout");
  redirect(`/financeiro/titulos/${titulo}?ok=estorno`);
}

export async function cancelarTituloAction(_: Estado, form: FormData): Promise<Estado> {
  const id = String(form.get("titulo_id") ?? "");
  try {
    const u = await eu();
    await cancelarTitulo(u, id, String(form.get("motivo") ?? ""));
  } catch (e) {
    return { erro: mensagem(e) };
  }
  revalidatePath("/", "layout");
  redirect(`/financeiro/titulos/${id}?ok=cancelado`);
}
