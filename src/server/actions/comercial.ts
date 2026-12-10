"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { usuarioAtual } from "../auth";
import {
  adicionarContrapartida, adicionarProposta, adicionarTarefa, atualizarContrapartida, atualizarOportunidade, concluirTarefa, ConfigImportacao, confirmarImportacao, criarOportunidade,
  decidirProposta, ErroCrm, mudarEtapa, OportunidadeEntrada, previaImportacao, vincularContrato,
} from "../comercial/crm";
import type { Etapa } from "@/lib/comercial/crm";

export type Estado = { erro?: string; ok?: string } | null;
async function eu() {
  const u = await usuarioAtual();
  if (!u) throw new ErroCrm("Sessão expirada. Entre de novo.");
  return u;
}
function mensagem(e: unknown) {
  if (e instanceof ErroCrm) return e.message;
  console.error("[comercial]", e);
  return "Não foi possível concluir. Tente de novo.";
}
const numeroBR = (v: unknown) => { const s = String(v ?? "").trim(); return !s ? "" : s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s; };

async function lerEnvio(form: FormData) {
  const arquivo = form.get("arquivo") as File | null;
  if (!arquivo || !arquivo.size) throw new ErroCrm("Escolha a planilha.");
  if (arquivo.size > 5 * 1024 * 1024) throw new ErroCrm("A planilha pode ter até 5 MB.");
  let cfg: unknown = {};
  try { cfg = JSON.parse(String(form.get("config_json") ?? "{}")); } catch { cfg = {}; }
  const p = ConfigImportacao.safeParse(cfg);
  if (!p.success) throw new ErroCrm(p.error.issues[0]?.message ?? "Confira o mapeamento.");
  return { nome: arquivo.name, bytes: Buffer.from(await arquivo.arrayBuffer()), cfg: p.data };
}

export type Previa = Awaited<ReturnType<typeof previaImportacao>>;
export async function previaAction(form: FormData): Promise<{ erro?: string; previa?: Previa }> {
  try {
    const e = await lerEnvio(form);
    return { previa: await previaImportacao(await eu(), e.nome, e.bytes, e.cfg) };
  } catch (err) {
    return { erro: mensagem(err) };
  }
}

export async function confirmarImportacaoAction(form: FormData): Promise<{ erro?: string }> {
  let id: string;
  try {
    const e = await lerEnvio(form);
    id = (await confirmarImportacao(await eu(), e.nome, e.bytes, e.cfg, String(form.get("chave") ?? ""))).id;
  } catch (err) {
    return { erro: mensagem(err) };
  }
  revalidatePath("/", "layout");
  redirect(`/comercial/importacoes/${id}?ok=1`);
}

function lerOportunidade(form: FormData) {
  return OportunidadeEntrada.safeParse({ ...Object.fromEntries(form), valor: numeroBR(form.get("valor")) });
}
export async function salvarOportunidadeAction(_: Estado, form: FormData): Promise<Estado> {
  let id = String(form.get("id") ?? "");
  try {
    const p = lerOportunidade(form);
    if (!p.success) return { erro: p.error.issues[0]?.message ?? "Confira os campos." };
    const u = await eu();
    if (id) await atualizarOportunidade(u, id, p.data);
    else id = await criarOportunidade(u, p.data);
  } catch (e) {
    return { erro: mensagem(e) };
  }
  revalidatePath("/", "layout");
  redirect(`/comercial/oportunidades/${id}?ok=salva`);
}

/** Ações da oportunidade (etapa, proposta, tarefa, contrapartida, contrato). */
export async function acaoOportunidadeAction(_: Estado, form: FormData): Promise<Estado> {
  const id = String(form.get("id") ?? "");
  const acao = String(form.get("acao") ?? "");
  const t = (k: string) => String(form.get(k) ?? "").trim() || null;
  try {
    const u = await eu();
    switch (acao) {
      case "etapa": await mudarEtapa(u, id, String(form.get("etapa")) as Etapa, t("motivo")); break;
      case "proposta": {
        const v = z.coerce.number().positive("Informe o valor da proposta.").safeParse(numeroBR(form.get("valor")));
        if (!v.success) return { erro: v.error.issues[0].message };
        if (!t("enviada_em")) return { erro: "Informe a data de envio." };
        await adicionarProposta(u, id, { valor: v.data, enviada_em: t("enviada_em")!, validade: t("validade"), descricao: t("descricao") });
        break;
      }
      case "proposta_aceita": case "proposta_recusada": await decidirProposta(u, id, String(form.get("proposta_id")), acao === "proposta_aceita" ? "aceita" : "recusada"); break;
      case "tarefa": if (!t("descricao")) return { erro: "Descreva a tarefa." }; await adicionarTarefa(u, id, { descricao: t("descricao")!.slice(0, 300), prazo: t("prazo"), responsavel_id: t("responsavel_id") }); break;
      case "concluir_tarefa": await concluirTarefa(u, id, String(form.get("tarefa_id"))); break;
      case "contrapartida": if (!t("descricao")) return { erro: "Descreva a contrapartida." }; await adicionarContrapartida(u, id, { descricao: t("descricao")!.slice(0, 300), quantidade: t("quantidade"), prazo: t("prazo") }); break;
      case "contrapartida_status": await atualizarContrapartida(u, id, String(form.get("contrapartida_id")), String(form.get("status")) as "entregue", t("evidencia")); break;
      case "vincular": await vincularContrato(u, id, t("contrato_id")); break;
      default: return { erro: "Ação inválida." };
    }
  } catch (e) {
    return { erro: mensagem(e) };
  }
  revalidatePath("/", "layout");
  redirect(`/comercial/oportunidades/${id}?ok=${acao}`);
}
