"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { usuarioAtual } from "../auth";
import { ErroCompras } from "../compras/requisicoes";
import {
  aprovarPedido, atualizarPedido, cancelarPedido, criarPedido, devolverPedido, enviarParaAprovacao, EnvioEntrada, marcarEnvio, PedidoEntrada,
  recusarPedido, salvarParametros,
} from "../compras/pedidos";

export type Estado = { erro?: string; ok?: string } | null;

async function eu() {
  const u = await usuarioAtual();
  if (!u) throw new ErroCompras("Sessão expirada. Entre de novo.");
  return u;
}
function mensagem(e: unknown) {
  if (e instanceof ErroCompras) return e.message;
  console.error("[pedidos]", e);
  return "Não foi possível gravar. Tente de novo.";
}
const numeroBR = (v: unknown) => {
  if (typeof v === "number") return v;
  const s = String(v ?? "").trim();
  if (!s) return "";
  return s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s;
};

/** Salva o pedido (cria ou altera) e, se pedido, envia para aprovação. O rascunho fica salvo mesmo se o envio for barrado. */
export async function salvarPedidoAction(_: Estado, form: FormData): Promise<Estado> {
  let id: string;
  const enviar = form.get("enviar") === "1";
  let erroEnvio: string | null = null;
  try {
    const u = await eu();
    let dados: Record<string, unknown> = {};
    try { dados = JSON.parse(String(form.get("dados_json") ?? "{}")); } catch { dados = {}; }
    const p = PedidoEntrada.safeParse({ ...dados, chave_envio: form.get("chave_envio") });
    if (!p.success) return { erro: p.error.issues[0]?.message ?? "Confira os campos." };
    const existente = String(form.get("id") ?? "");
    if (existente) {
      await atualizarPedido(u, existente, p.data);
      id = existente;
    } else id = (await criarPedido(u, p.data, false)).id;
    if (enviar) {
      try { await enviarParaAprovacao(u, id); } catch (e) { erroEnvio = mensagem(e); }
    }
  } catch (e) {
    return { erro: mensagem(e) };
  }
  revalidatePath("/", "layout");
  if (erroEnvio) redirect(`/compras/pedidos/${id}?erro=${encodeURIComponent(erroEnvio)}`);
  redirect(`/compras/pedidos/${id}?ok=${enviar ? "enviar_aprovacao" : "salvo"}`);
}

export async function decisaoPedidoAction(_: Estado, form: FormData): Promise<Estado> {
  const id = String(form.get("id") ?? "");
  const acao = String(form.get("acao") ?? "");
  const motivo = String(form.get("motivo") ?? "");
  const chave = z.string().uuid().safeParse(form.get("chave")).data ?? null;
  let repetido = false;
  try {
    const u = await eu();
    if (acao === "enviar_aprovacao") await enviarParaAprovacao(u, id);
    else if (acao === "aprovar") repetido = (await aprovarPedido(u, id, motivo.trim() || null, chave)).repetido;
    else if (acao === "devolver") repetido = (await devolverPedido(u, id, motivo, chave)).repetido;
    else if (acao === "recusar") repetido = (await recusarPedido(u, id, motivo, chave)).repetido;
    else if (acao === "cancelar") repetido = (await cancelarPedido(u, id, motivo, chave)).repetido;
    else return { erro: "Ação inválida." };
  } catch (e) {
    return { erro: mensagem(e) };
  }
  revalidatePath("/", "layout");
  redirect(`/compras/pedidos/${id}?ok=${repetido ? "repetido" : acao}`);
}

export async function envioPedidoAction(_: Estado, form: FormData): Promise<Estado> {
  const id = String(form.get("id") ?? "");
  let repetido = false;
  try {
    const p = EnvioEntrada.safeParse(Object.fromEntries(form));
    if (!p.success) return { erro: p.error.issues[0]?.message ?? "Confira os campos." };
    repetido = (await marcarEnvio(await eu(), id, p.data)).repetido;
  } catch (e) {
    return { erro: mensagem(e) };
  }
  revalidatePath("/", "layout");
  redirect(`/compras/pedidos/${id}?ok=${repetido ? "repetido" : "envio"}`);
}

const ParametrosForm = z.object({
  cotacoes_minimas: z.coerce.number().int().min(0, "Mínimo 0.").max(10, "Máximo 10."),
  cotacao_a_partir_de: z.coerce.number().min(0),
  pedido_direto_permitido: z.boolean(),
  pedido_direto_limite: z.union([z.literal(""), z.coerce.number().min(0)]).transform((v) => (v === "" ? null : v)),
  natureza_padrao_id: z.string().uuid().optional().nullable().or(z.literal("")).transform((v) => v || null),
});
export async function salvarParametrosAction(_: Estado, form: FormData): Promise<Estado> {
  try {
    const p = ParametrosForm.safeParse({
      cotacoes_minimas: form.get("cotacoes_minimas"), cotacao_a_partir_de: numeroBR(form.get("cotacao_a_partir_de")) || 0,
      pedido_direto_permitido: form.get("pedido_direto_permitido") === "on", pedido_direto_limite: numeroBR(form.get("pedido_direto_limite")),
      natureza_padrao_id: form.get("natureza_padrao_id"),
    });
    if (!p.success) return { erro: p.error.issues[0]?.message ?? "Confira os campos." };
    await salvarParametros(await eu(), p.data);
    revalidatePath("/", "layout");
    return { ok: "Regras de compra salvas." };
  } catch (e) {
    return { erro: mensagem(e) };
  }
}
