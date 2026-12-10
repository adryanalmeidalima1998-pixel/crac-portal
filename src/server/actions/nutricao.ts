"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { usuarioAtual } from "../auth";
import { ErroNutricao } from "../nutricao/comum";
import {
  abastecerCozinha, CardapioEntrada, confirmarPreparo, estornarPreparo, FichaEntrada, mudarStatusCardapio, ProducaoEntrada, requisitarFaltas, salvarCardapio,
  salvarFicha, salvarParametros,
} from "../nutricao/cardapios";
import {
  AvaliacaoEntrada, cancelarDispensacao, confirmarEntregaDispensacao, DispensacaoEntrada, HidratacaoEntrada, PlanoEntrada, registrarAvaliacao, registrarDispensacao,
  registrarHidratacao, registrarPlano, solicitarSuplementos,
} from "../nutricao/acompanhamento";
import { ErroEstoque, Transferencia, transferir } from "../estoque";

export type Estado = { erro?: string; ok?: string } | null;
async function eu() {
  const u = await usuarioAtual();
  if (!u) throw new ErroNutricao("Sessão expirada. Entre de novo.");
  return u;
}
function mensagem(e: unknown) {
  if (e instanceof ErroNutricao || e instanceof ErroEstoque) return e.message;
  console.error("[nutricao]", e);
  return "Não foi possível gravar. Tente de novo.";
}
const br = (v: unknown) => { const s = String(v ?? "").trim(); return !s ? "" : s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s; };
const campos = (form: FormData) => Object.fromEntries([...form.entries()].filter(([, v]) => typeof v === "string"));
const json = (form: FormData, k: string) => { try { return JSON.parse(String(form.get(k) ?? "null")); } catch { return null; } };
const uuid = (v: unknown) => z.string().uuid().safeParse(v).data ?? null;
const DIA = /^\d{4}-\d{2}-\d{2}$/;

export async function salvarFichaAction(_: Estado, form: FormData): Promise<Estado> {
  let id: string;
  try {
    const p = FichaEntrada.safeParse(json(form, "dados_json"));
    if (!p.success) return { erro: p.error.issues[0]?.message ?? "Confira os campos." };
    id = await salvarFicha(await eu(), uuid(form.get("id")), p.data);
  } catch (e) { return { erro: mensagem(e) }; }
  revalidatePath("/", "layout");
  redirect(`/nutricao/fichas/${id}?ok=1`);
}

export async function salvarCardapioAction(_: Estado, form: FormData): Promise<Estado> {
  let id: string;
  try {
    const p = CardapioEntrada.safeParse({ ...json(form, "dados_json"), chave_envio: form.get("chave_envio") });
    if (!p.success) return { erro: p.error.issues[0]?.message ?? "Confira os campos." };
    id = await salvarCardapio(await eu(), uuid(form.get("id")), p.data);
  } catch (e) { return { erro: mensagem(e) }; }
  revalidatePath("/", "layout");
  redirect(`/nutricao/cardapios/${id}?ok=salvo`);
}

export async function cardapioStatusAction(_: Estado, form: FormData): Promise<Estado> {
  const id = String(form.get("id") ?? "");
  const para = String(form.get("para") ?? "");
  try {
    if (para !== "publicado" && para !== "rascunho" && para !== "cancelado") return { erro: "Ação inválida." };
    await mudarStatusCardapio(await eu(), id, para, String(form.get("motivo") ?? "").trim() || null);
  } catch (e) { return { erro: mensagem(e) }; }
  revalidatePath("/", "layout");
  redirect(`/nutricao/cardapios/${id}?ok=${para}`);
}

/** Ações da tela da cozinha: abastecer (transferir), requisitar o que falta, confirmar e estornar o preparo. */
export async function cozinhaAction(_: Estado, form: FormData): Promise<Estado> {
  const dia = String(form.get("dia") ?? "");
  const acao = String(form.get("acao") ?? "");
  let extra = "";
  try {
    if (!DIA.test(dia)) return { erro: "Data inválida." };
    const u = await eu();
    const chave = uuid(form.get("chave"));
    if (!chave) return { erro: "Recarregue a página e tente de novo." };
    if (acao === "abastecer") {
      const itens = (json(form, "itens_json") as { item_id: string; quantidade: string }[] | null ?? []).map((i) => ({ item_id: i.item_id, quantidade: Number(br(i.quantidade)) || 0 }));
      const r = await abastecerCozinha(u, dia, itens, chave);
      extra = `&n=${r.transferencias}`;
    } else if (acao === "requisitar") {
      const r = await requisitarFaltas(u, dia, chave);
      extra = `&req=${r.numero}${r.erro_envio ? `&erro_envio=${encodeURIComponent(r.erro_envio)}` : ""}`;
    } else if (acao === "confirmar") {
      const itens = (json(form, "itens_json") as { item_id: string; consumo: string; perda: string }[] | null ?? [])
        .map((i) => ({ item_id: i.item_id, consumo: br(i.consumo) || "0", perda: br(i.perda) || "0" }));
      const p = ProducaoEntrada.safeParse({ ...campos(form), descarte_kg: br(form.get("descarte_kg")) || "0", itens, chave });
      if (!p.success) return { erro: p.error.issues[0]?.message ?? "Confira os campos." };
      const r = await confirmarPreparo(u, String(form.get("refeicao_id") ?? ""), p.data);
      if (r.repetido) extra = "&repetido=1";
    } else if (acao === "estornar") {
      await estornarPreparo(u, String(form.get("producao_id") ?? ""), String(form.get("motivo") ?? ""), chave);
    } else return { erro: "Ação inválida." };
  } catch (e) { return { erro: mensagem(e) }; }
  revalidatePath("/", "layout");
  redirect(`/nutricao/cozinha?data=${dia}&ok=${acao}${extra}`);
}

export async function atletaAction(_: Estado, form: FormData): Promise<Estado> {
  const id = Number(form.get("atleta_id"));
  const acao = String(form.get("acao") ?? "");
  try {
    const u = await eu();
    if (!Number.isInteger(id) || id <= 0) return { erro: "Atleta não encontrado." };
    const f = campos(form);
    const dec = (ks: string[]) => Object.fromEntries(Object.entries(f).map(([k, v]) => [k, ks.includes(k) ? br(v) : v]));
    if (acao === "avaliacao") {
      const p = AvaliacaoEntrada.safeParse(dec(["peso_kg", "estatura_cm", "gordura_pct", "massa_magra_kg", "massa_muscular_kg", "soma_dobras_mm"]));
      if (!p.success) return { erro: p.error.issues[0]?.message ?? "Confira os campos." };
      await registrarAvaliacao(u, id, p.data);
    } else if (acao === "plano") {
      const p = PlanoEntrada.safeParse(f);
      if (!p.success) return { erro: p.error.issues[0]?.message ?? "Confira os campos." };
      await registrarPlano(u, id, p.data);
    } else if (acao === "hidratacao") {
      const p = HidratacaoEntrada.safeParse(dec(["peso_pre_kg", "peso_pos_kg"]));
      if (!p.success) return { erro: p.error.issues[0]?.message ?? "Confira os campos." };
      await registrarHidratacao(u, id, p.data);
    } else return { erro: "Ação inválida." };
  } catch (e) { return { erro: mensagem(e) }; }
  revalidatePath("/", "layout");
  redirect(`/nutricao/atletas/${id}?ok=${acao}`);
}

export async function suplementoAction(_: Estado, form: FormData): Promise<Estado> {
  const acao = String(form.get("acao") ?? "");
  const volta = String(form.get("volta") ?? "/nutricao/suplementacao");
  let extra = "";
  try {
    const u = await eu();
    if (acao === "dispensar") {
      const p = DispensacaoEntrada.safeParse({ ...campos(form), quantidade: br(form.get("quantidade")) });
      if (!p.success) return { erro: p.error.issues[0]?.message ?? "Confira os campos." };
      await registrarDispensacao(u, p.data);
    } else if (acao === "entregar") {
      const chave = uuid(form.get("chave"));
      if (!chave) return { erro: "Recarregue a página." };
      await confirmarEntregaDispensacao(u, String(form.get("id") ?? ""), String(form.get("recebido_por") ?? ""), chave);
    } else if (acao === "cancelar") {
      await cancelarDispensacao(u, String(form.get("id") ?? ""), String(form.get("motivo") ?? ""));
    } else if (acao === "solicitar") {
      const chave = uuid(form.get("chave"));
      if (!chave) return { erro: "Recarregue a página." };
      const itens = [...form.entries()].filter(([k]) => k.startsWith("q_")).map(([k, v]) => ({ item_id: k.slice(2), quantidade: Number(br(v)) || 0 }));
      const id = await solicitarSuplementos(u, itens, String(form.get("justificativa") ?? ""), chave);
      extra = `&req=${id}`;
    } else return { erro: "Ação inválida." };
  } catch (e) { return { erro: mensagem(e) }; }
  revalidatePath("/", "layout");
  redirect(`${volta.startsWith("/nutricao/") ? volta : "/nutricao/suplementacao"}?ok=${acao}${extra}`);
}

export async function parametrosNutricaoAction(_: Estado, form: FormData): Promise<Estado> {
  try {
    const f = campos(form);
    const p = z.object({ local_cozinha_id: z.string().uuid(), local_almoxarifado_id: z.string().uuid(), local_suplementos_id: z.string().uuid(),
      centro_custo_id: z.string().uuid().or(z.literal("")).transform((v) => v || null) }).safeParse(f);
    if (!p.success) return { erro: "Escolha os três locais." };
    await salvarParametros(await eu(), p.data);
  } catch (e) { return { erro: mensagem(e) }; }
  revalidatePath("/", "layout");
  redirect("/nutricao/configuracao?ok=1");
}

export async function transferenciaAction(_: Estado, form: FormData): Promise<Estado> {
  try {
    const p = Transferencia.safeParse({ ...campos(form), quantidade: br(form.get("quantidade")) });
    if (!p.success) return { erro: p.error.issues[0]?.message ?? "Confira os campos." };
    await transferir(await eu(), p.data);
  } catch (e) { return { erro: mensagem(e) }; }
  revalidatePath("/", "layout");
  redirect("/estoque/movimentos?origem=transferencia&ok=transferencia");
}
