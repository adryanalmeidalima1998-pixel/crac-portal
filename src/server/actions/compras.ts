"use server";
import { permite } from "@/lib/permissoes";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { usuarioAtual } from "../auth";
import { query } from "../db";
import {
  anexar, aprovarRequisicao, atualizarRequisicao, cancelarRequisicao, criarRequisicao, devolverRequisicao, ErroCompras, recusarRequisicao,
  removerAnexo, RequisicaoEntrada, enviarRequisicao,
} from "../compras/requisicoes";
import { confirmarEntrega, criarItem, ErroEstoque, ItemForm, movimentar, MovimentoForm } from "../estoque";

export type Estado = { erro?: string; ok?: string } | null;

async function eu() {
  const u = await usuarioAtual();
  if (!u) throw new ErroCompras("Sessão expirada. Entre de novo.");
  return u;
}
function mensagem(e: unknown) {
  if (e instanceof ErroCompras || e instanceof ErroEstoque) return e.message;
  console.error("[compras]", e);
  return "Não foi possível gravar. Tente de novo.";
}
const numeroBR = (v: unknown) => {
  if (typeof v === "number") return v;
  const s = String(v ?? "").trim();
  if (!s) return "";
  return s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s;
};

function lerRequisicao(form: FormData) {
  let itens: unknown[] = [];
  try { itens = JSON.parse(String(form.get("itens_json") ?? "[]")); } catch { itens = []; }
  return RequisicaoEntrada.safeParse({
    ...Object.fromEntries(form),
    itens: (itens as Record<string, unknown>[]).map((i) => ({ ...i, quantidade: numeroBR(i.quantidade), valor_unitario_estimado: numeroBR(i.valor_unitario_estimado) })),
  });
}

export async function salvarRequisicaoAction(_: Estado, form: FormData): Promise<Estado> {
  let id: string;
  const enviar = form.get("enviar") === "1";
  let erroEnvio: string | null = null;
  try {
    const u = await eu();
    const p = lerRequisicao(form);
    if (!p.success) return { erro: p.error.issues[0]?.message ?? "Confira os campos." };
    const existente = String(form.get("id") ?? "");
    if (existente) await atualizarRequisicao(u, existente, p.data);
    const manut = z.string().uuid().safeParse(form.get("manutencao_id")).data ?? null;
    id = existente || (await criarRequisicao(u, p.data, false, manut));
    if (enviar) {
      // O rascunho fica salvo mesmo se o envio for recusado (ex.: falta valor estimado): o erro aparece na requisição.
      try { await enviarRequisicao(u, id); } catch (e) { erroEnvio = mensagem(e); }
    }
  } catch (e) {
    return { erro: mensagem(e) };
  }
  revalidatePath("/", "layout");
  if (erroEnvio) redirect(`/compras/requisicoes/${id}?erro=${encodeURIComponent(erroEnvio)}`);
  redirect(`/compras/requisicoes/${id}?ok=${enviar ? "enviar" : "salva"}`);
}

export async function decisaoAction(_: Estado, form: FormData): Promise<Estado> {
  const id = String(form.get("id") ?? "");
  const acao = String(form.get("acao") ?? "");
  const motivo = String(form.get("motivo") ?? "");
  try {
    const u = await eu();
    if (acao === "enviar") await enviarRequisicao(u, id);
    else if (acao === "aprovar") await aprovarRequisicao(u, id, motivo.trim() || null);
    else if (acao === "devolver") await devolverRequisicao(u, id, motivo);
    else if (acao === "recusar") await recusarRequisicao(u, id, motivo);
    else if (acao === "cancelar") await cancelarRequisicao(u, id, motivo);
    else return { erro: "Ação inválida." };
  } catch (e) {
    return { erro: mensagem(e) };
  }
  revalidatePath("/", "layout");
  redirect(`/compras/requisicoes/${id}?ok=${acao}`);
}

export async function anexarAction(_: Estado, form: FormData): Promise<Estado> {
  const id = String(form.get("id") ?? "");
  try {
    await anexar(await eu(), id, form.get("arquivo") as File);
  } catch (e) {
    return { erro: mensagem(e) };
  }
  revalidatePath(`/compras/requisicoes/${id}`);
  return { ok: "Anexo incluído." };
}

export async function removerAnexoAction(form: FormData) {
  const id = String(form.get("id") ?? "");
  await removerAnexo(await eu(), id, String(form.get("anexo_id") ?? ""));
  revalidatePath(`/compras/requisicoes/${id}`);
}

export async function entregarAction(_: Estado, form: FormData): Promise<Estado> {
  try {
    const r = await confirmarEntrega(await eu(), String(form.get("reserva_id") ?? ""), String(form.get("recebido_por") ?? ""), String(form.get("chave_envio") ?? ""));
    revalidatePath("/", "layout");
    return { ok: r.repetido ? "Essa entrega já tinha sido confirmada." : "Entrega confirmada e saldo baixado." };
  } catch (e) {
    return { erro: mensagem(e) };
  }
}

export async function criarItemAction(_: Estado, form: FormData): Promise<Estado> {
  try {
    const p = ItemForm.safeParse({ ...Object.fromEntries(form), estoque_minimo: numeroBR(form.get("estoque_minimo")) || 0, custo_referencia: numeroBR(form.get("custo_referencia")),
      controla_lote: form.get("controla_lote") === "on", controla_validade: form.get("controla_validade") === "on" });
    if (!p.success) return { erro: p.error.issues[0]?.message ?? "Confira os campos." };
    await criarItem(await eu(), p.data);
    revalidatePath("/estoque/itens");
    return { ok: "Item cadastrado." };
  } catch (e) {
    return { erro: mensagem(e) };
  }
}

export async function movimentarAction(_: Estado, form: FormData): Promise<Estado> {
  try {
    const p = MovimentoForm.safeParse({ ...Object.fromEntries(form), quantidade: numeroBR(form.get("quantidade")), custo_unitario: numeroBR(form.get("custo_unitario")) });
    if (!p.success) return { erro: p.error.issues[0]?.message ?? "Confira os campos." };
    await movimentar(await eu(), p.data);
    revalidatePath("/", "layout");
    return { ok: "Movimento registrado." };
  } catch (e) {
    return { erro: mensagem(e) };
  }
}

// ---------------------------------------------------------------- alçadas (Configurações, só administrador)
const AlcadaForm = z.object({
  id: z.string().uuid().optional().or(z.literal("")).transform((v) => v || null),
  nome: z.string().trim().min(2).max(80),
  quem: z.string().regex(/^(perfil|usuario):.+$/, "Escolha o perfil ou o usuário."),
  valor_maximo: z.union([z.literal(""), z.coerce.number().min(0)]).transform((v) => (v === "" ? null : v)),
  centro_custo_id: z.string().uuid().optional().or(z.literal("")).transform((v) => v || null),
  ativo: z.boolean(),
  documentos: z.array(z.enum(["requisicao", "pedido"])).min(1, "Marque se a alçada vale para requisição, pedido ou os dois."),
});
export async function salvarAlcadaAction(_: Estado, form: FormData): Promise<Estado> {
  try {
    const u = await eu();
    if (!permite(u.perfil, "cfg.config", "alcadas")) return { erro: "Só o administrador e a presidência alteram alçadas." };
    const p = AlcadaForm.safeParse({ ...Object.fromEntries(form), valor_maximo: numeroBR(form.get("valor_maximo")), ativo: form.get("id") ? form.get("ativo") === "on" : true,
      documentos: form.getAll("documentos").map(String) });
    if (!p.success) return { erro: p.error.issues[0]?.message ?? "Confira os campos." };
    const [tipo, valor] = p.data.quem.split(":");
    const perfil = tipo === "perfil" ? valor : null;
    const usuario = tipo === "usuario" ? valor : null;
    if (p.data.id)
      await query("UPDATE cmp_alcadas SET nome=$2, perfil=$3, usuario_id=$4, valor_maximo=$5, centro_custo_id=$6, ativo=$7, documentos=$8 WHERE id=$1",
        [p.data.id, p.data.nome, perfil, usuario, p.data.valor_maximo, p.data.centro_custo_id, p.data.ativo, p.data.documentos]);
    else
      await query("INSERT INTO cmp_alcadas (nome, perfil, usuario_id, valor_maximo, centro_custo_id, documentos) VALUES ($1,$2,$3,$4,$5,$6)",
        [p.data.nome, perfil, usuario, p.data.valor_maximo, p.data.centro_custo_id, p.data.documentos]);
    await query("INSERT INTO auditoria (usuario_id, acao, alvo, detalhes) VALUES ($1, 'alcada.salvar', $2, $3)", [u.id, p.data.nome, JSON.stringify({ ...p.data, quem: undefined, perfil, usuario })]);
    revalidatePath("/", "layout");
    return { ok: "Alçada salva." };
  } catch (e) {
    return { erro: mensagem(e) };
  }
}
