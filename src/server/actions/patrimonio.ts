"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { usuarioAtual } from "../auth";
import { ErroPatrimonio } from "../patrimonio/comum";
import {
  atualizarImovel, criarImovel, desvincularLocacao, DocumentoEntrada, ImovelEntrada, ParametrosEntrada, registrarDocumento, salvarParametros, vincularLocacao,
} from "../patrimonio/imoveis";
import { atualizarBem, baixarBem, BemEntrada, criarBem, transferirBem } from "../patrimonio/bens";
import {
  atualizarManutencao, criarManutencao, desvincularRequisicao, ManutencaoEntrada, mudarSituacao, vincularRequisicao,
} from "../patrimonio/manutencoes";
import type { SituacaoManutencao } from "@/lib/patrimonio/regras";

export type Estado = { erro?: string; ok?: string } | null;
async function eu() {
  const u = await usuarioAtual();
  if (!u) throw new ErroPatrimonio("Sessão expirada. Entre de novo.");
  return u;
}
function mensagem(e: unknown) {
  if (e instanceof ErroPatrimonio) return e.message;
  console.error("[patrimonio]", e);
  return "Não foi possível gravar. Tente de novo.";
}
const numeroBR = (v: unknown) => { const s = String(v ?? "").trim(); return !s ? "" : s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s; };
const campos = (form: FormData) => Object.fromEntries([...form.entries()].filter(([, v]) => typeof v === "string"));
const uuid = (v: unknown) => z.string().uuid().safeParse(v).data ?? null;

export async function salvarImovelAction(_: Estado, form: FormData): Promise<Estado> {
  let id: string;
  try {
    const u = await eu();
    const f = campos(form);
    const p = ImovelEntrada.safeParse({ ...f, area_m2: numeroBR(f.area_m2) });
    if (!p.success) return { erro: p.error.issues[0]?.message ?? "Confira os campos." };
    const existente = uuid(form.get("id"));
    if (existente) { await atualizarImovel(u, existente, p.data); id = existente; } else id = await criarImovel(u, p.data);
  } catch (e) { return { erro: mensagem(e) }; }
  revalidatePath("/", "layout");
  redirect(`/patrimonio/imoveis/${id}?ok=salvo`);
}

export async function acaoImovelAction(_: Estado, form: FormData): Promise<Estado> {
  const id = String(form.get("id") ?? "");
  const acao = String(form.get("acao") ?? "");
  try {
    const u = await eu();
    if (acao === "documento") {
      const p = DocumentoEntrada.safeParse({ ...campos(form), imovel_id: id });
      if (!p.success) return { erro: p.error.issues[0]?.message ?? "Confira os campos do documento." };
      await registrarDocumento(u, p.data, form.get("arquivo") as File | null);
    } else if (acao === "vincular_locacao") {
      const k = uuid(form.get("contrato_id"));
      if (!k) return { erro: "Escolha o contrato." };
      await vincularLocacao(u, id, k);
    } else if (acao === "desvincular_locacao") {
      const l = uuid(form.get("locacao_id"));
      if (!l) return { erro: "Locação não encontrada." };
      await desvincularLocacao(u, l, String(form.get("motivo") ?? ""));
    } else return { erro: "Ação inválida." };
  } catch (e) { return { erro: mensagem(e) }; }
  revalidatePath("/", "layout");
  redirect(`/patrimonio/imoveis/${id}?ok=${acao}`);
}

export async function salvarParametrosAction(_: Estado, form: FormData): Promise<Estado> {
  try {
    const p = ParametrosEntrada.safeParse(campos(form));
    if (!p.success) return { erro: p.error.issues[0]?.message ?? "Confira os campos." };
    await salvarParametros(await eu(), p.data);
  } catch (e) { return { erro: mensagem(e) }; }
  revalidatePath("/", "layout");
  redirect("/patrimonio/configuracao?ok=1");
}

export async function salvarBemAction(_: Estado, form: FormData): Promise<Estado> {
  let id: string;
  try {
    const u = await eu();
    const f = campos(form);
    const p = BemEntrada.safeParse({ ...f, valor_aquisicao: numeroBR(f.valor_aquisicao) });
    if (!p.success) return { erro: p.error.issues[0]?.message ?? "Confira os campos." };
    const existente = uuid(form.get("id"));
    if (existente) { await atualizarBem(u, existente, p.data); id = existente; } else id = await criarBem(u, p.data);
  } catch (e) { return { erro: mensagem(e) }; }
  revalidatePath("/", "layout");
  redirect(`/patrimonio/bens/${id}?ok=salvo`);
}

export async function acaoBemAction(_: Estado, form: FormData): Promise<Estado> {
  const id = String(form.get("id") ?? "");
  const acao = String(form.get("acao") ?? "");
  try {
    const u = await eu();
    if (acao === "transferir") await transferirBem(u, id, uuid(form.get("para_imovel_id")), String(form.get("motivo") ?? "").trim() || null, uuid(form.get("chave")));
    else if (acao === "baixar") await baixarBem(u, id, String(form.get("motivo") ?? ""));
    else return { erro: "Ação inválida." };
  } catch (e) { return { erro: mensagem(e) }; }
  revalidatePath("/", "layout");
  redirect(`/patrimonio/bens/${id}?ok=${acao}`);
}

export async function salvarManutencaoAction(_: Estado, form: FormData): Promise<Estado> {
  let id: string;
  try {
    const u = await eu();
    const f = campos(form);
    const p = ManutencaoEntrada.safeParse({ ...f, custo_previsto: numeroBR(f.custo_previsto) || 0 });
    if (!p.success) return { erro: p.error.issues[0]?.message ?? "Confira os campos." };
    const existente = uuid(form.get("id"));
    if (existente) { await atualizarManutencao(u, existente, p.data); id = existente; } else id = await criarManutencao(u, p.data);
  } catch (e) { return { erro: mensagem(e) }; }
  revalidatePath("/", "layout");
  redirect(`/patrimonio/manutencoes/${id}?ok=salva`);
}

export async function acaoManutencaoAction(_: Estado, form: FormData): Promise<Estado> {
  const id = String(form.get("id") ?? "");
  const acao = String(form.get("acao") ?? "");
  try {
    const u = await eu();
    if (acao === "situacao")
      await mudarSituacao(u, id, String(form.get("para") ?? "") as SituacaoManutencao, {
        motivo: String(form.get("motivo") ?? "").trim() || null, solucao: String(form.get("solucao") ?? "").trim() || null, chave: uuid(form.get("chave")),
      });
    else if (acao === "vincular_requisicao") {
      const r = uuid(form.get("requisicao_id"));
      if (!r) return { erro: "Escolha a requisição." };
      await vincularRequisicao(u, id, r);
    } else if (acao === "desvincular_requisicao") {
      const r = uuid(form.get("requisicao_id"));
      if (!r) return { erro: "Requisição não encontrada." };
      await desvincularRequisicao(u, id, r);
    } else return { erro: "Ação inválida." };
  } catch (e) { return { erro: mensagem(e) }; }
  revalidatePath("/", "layout");
  redirect(`/patrimonio/manutencoes/${id}?ok=${acao}`);
}
