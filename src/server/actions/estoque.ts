"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { usuarioAtual } from "../auth";
import { Baixa, darBaixa, EntradaAvulsa, ErroEstoque, estornarMovimento, registrarEntradaAvulsa } from "../estoque";
import { ErroCompras } from "../compras/requisicoes";
import { estornarRecebimento, RecebimentoEntrada, registrarRecebimento } from "../compras/recebimentos";

export type Estado = { erro?: string; ok?: string } | null;

async function eu() {
  const u = await usuarioAtual();
  if (!u) throw new ErroEstoque("Sessão expirada. Entre de novo.");
  return u;
}
function mensagem(e: unknown) {
  if (e instanceof ErroEstoque || e instanceof ErroCompras) return e.message;
  console.error("[estoque]", e);
  return "Não foi possível gravar. Tente de novo.";
}
const numeroBR = (v: unknown) => {
  const s = String(v ?? "").trim();
  if (!s) return "";
  return s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s;
};

export async function entradaAvulsaAction(_: Estado, form: FormData): Promise<Estado> {
  let id: string;
  try {
    const p = EntradaAvulsa.safeParse({ ...Object.fromEntries(form), quantidade: numeroBR(form.get("quantidade")), custo_unitario: numeroBR(form.get("custo_unitario")) });
    if (!p.success) return { erro: p.error.issues[0]?.message ?? "Confira os campos." };
    id = (await registrarEntradaAvulsa(await eu(), p.data)).id;
  } catch (e) {
    return { erro: mensagem(e) };
  }
  revalidatePath("/", "layout");
  redirect(`/estoque/movimentos/${id}?ok=entrada`);
}

export async function baixaAction(_: Estado, form: FormData): Promise<Estado> {
  let id: string;
  try {
    const p = Baixa.safeParse({ ...Object.fromEntries(form), quantidade: numeroBR(form.get("quantidade")) });
    if (!p.success) return { erro: p.error.issues[0]?.message ?? "Confira os campos." };
    id = (await darBaixa(await eu(), p.data)).id;
  } catch (e) {
    return { erro: mensagem(e) };
  }
  revalidatePath("/", "layout");
  redirect(`/estoque/movimentos/${id}?ok=baixa`);
}

export async function estornoMovimentoAction(_: Estado, form: FormData): Promise<Estado> {
  let id: string;
  try {
    id = (await estornarMovimento(await eu(), String(form.get("id") ?? ""), String(form.get("motivo") ?? ""), String(form.get("chave") ?? ""))).id;
  } catch (e) {
    return { erro: mensagem(e) };
  }
  revalidatePath("/", "layout");
  redirect(`/estoque/movimentos/${id}?ok=estorno`);
}

export async function recebimentoAction(_: Estado, form: FormData): Promise<Estado> {
  let pedido = "";
  let r: Awaited<ReturnType<typeof registrarRecebimento>>;
  try {
    let dados: Record<string, unknown> = {};
    try { dados = JSON.parse(String(form.get("dados_json") ?? "{}")); } catch { dados = {}; }
    const p = RecebimentoEntrada.safeParse({ ...dados, chave_envio: form.get("chave_envio") });
    if (!p.success) return { erro: p.error.issues[0]?.message ?? "Confira os campos." };
    pedido = p.data.pedido_id;
    r = await registrarRecebimento(await eu(), p.data);
  } catch (e) {
    return { erro: mensagem(e) };
  }
  revalidatePath("/", "layout");
  redirect(`/compras/pedidos/${pedido}?ok=${r.repetido ? "repetido" : "recebido"}&rec=${encodeURIComponent(r.numero)}${r.titulo ? `&titulo=${encodeURIComponent(r.titulo)}` : r.titulo_da_nota ? `&titulo_nota=${encodeURIComponent(r.titulo_da_nota)}` : r.titulo_situacao === "pendente" ? "&titulo_pendente=1" : ""}`);
}

export async function estornoRecebimentoAction(_: Estado, form: FormData): Promise<Estado> {
  const pedido = String(form.get("pedido_id") ?? "");
  try {
    await estornarRecebimento(await eu(), String(form.get("id") ?? ""), String(form.get("motivo") ?? ""));
  } catch (e) {
    return { erro: mensagem(e) };
  }
  revalidatePath("/", "layout");
  redirect(`/compras/pedidos/${pedido}?ok=estorno_recebimento`);
}
