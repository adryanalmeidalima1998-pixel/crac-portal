"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { usuarioAtual } from "../auth";
import { definirParceiro, ErroFutebol, Movimentacao, moverAtleta, salvarComissao, vincularContrato } from "../futebol/elenco";
import { excluirSessao, ExercicioEntrada, JogoEntrada, salvarExercicio, salvarJogo, salvarSessao, SessaoEntrada } from "../futebol/programacao";

export type Estado = { erro?: string; ok?: string } | null;
async function eu() {
  const u = await usuarioAtual();
  if (!u) throw new ErroFutebol("Sessão expirada. Entre de novo.");
  return u;
}
function mensagem(e: unknown) {
  if (e instanceof ErroFutebol) return e.message;
  console.error("[futebol]", e);
  return "Não foi possível gravar. Tente de novo.";
}
const campos = (form: FormData) => Object.fromEntries([...form.entries()].filter(([, v]) => typeof v === "string"));
const uuid = (v: unknown) => z.string().uuid().safeParse(v).data ?? null;
const json = (form: FormData) => { try { return JSON.parse(String(form.get("dados_json") ?? "{}")); } catch { return {}; } };

export async function salvarSessaoAction(_: Estado, form: FormData): Promise<Estado> {
  let id: string;
  try {
    const p = SessaoEntrada.safeParse({ ...json(form), chave_envio: form.get("chave_envio") });
    if (!p.success) return { erro: p.error.issues[0]?.message ?? "Confira os campos." };
    id = await salvarSessao(await eu(), uuid(form.get("id")), p.data);
  } catch (e) { return { erro: mensagem(e) }; }
  revalidatePath("/", "layout");
  redirect(`/futebol/sessoes/${id}?ok=salva`);
}

export async function salvarJogoAction(_: Estado, form: FormData): Promise<Estado> {
  let id: string;
  try {
    const p = JogoEntrada.safeParse(campos(form));
    if (!p.success) return { erro: p.error.issues[0]?.message ?? "Confira os campos." };
    id = await salvarJogo(await eu(), uuid(form.get("id")), p.data);
  } catch (e) { return { erro: mensagem(e) }; }
  revalidatePath("/", "layout");
  redirect(`/futebol/jogos/${id}?ok=1`);
}

export async function salvarExercicioAction(_: Estado, form: FormData): Promise<Estado> {
  try {
    const f = campos(form);
    const p = ExercicioEntrada.safeParse({ ...f, favorito: f.favorito === "on", arquivado: f.arquivado === "on" });
    if (!p.success) return { erro: p.error.issues[0]?.message ?? "Confira os campos." };
    await salvarExercicio(await eu(), uuid(form.get("id")), p.data);
  } catch (e) { return { erro: mensagem(e) }; }
  revalidatePath("/", "layout");
  redirect("/futebol/exercicios?ok=1");
}

/** Ações de ficha, agenda e equipe (campos ocultos "acao"). */
export async function futebolAction(_: Estado, form: FormData): Promise<Estado> {
  const acao = String(form.get("acao") ?? "");
  let destino = "/futebol";
  try {
    const u = await eu();
    if (acao === "mover") {
      const id = Number(form.get("atleta_id"));
      const p = Movimentacao.safeParse(campos(form));
      if (!p.success) return { erro: p.error.issues[0]?.message ?? "Confira os campos." };
      await moverAtleta(u, id, p.data);
      destino = `/futebol/atletas/${id}?ok=mover`;
    } else if (acao === "vincular_contrato") {
      const id = Number(form.get("atleta_id"));
      const k = uuid(form.get("contrato_id"));
      if (!k) return { erro: "Escolha o contrato." };
      await vincularContrato(u, id, k);
      destino = `/futebol/atletas/${id}?ok=contrato`;
    } else if (acao === "parceiro") {
      const id = Number(form.get("atleta_id"));
      await definirParceiro(u, id, uuid(form.get("parceiro_id")));
      destino = `/futebol/atletas/${id}?ok=parceiro`;
    } else if (acao === "comissao" || acao === "comissao_remover") {
      const eq = String(form.get("equipe_id") ?? ""), us = uuid(form.get("usuario_id"));
      if (!us) return { erro: "Escolha o usuário." };
      await salvarComissao(u, eq, us, acao === "comissao" ? String(form.get("funcao") ?? "treinador") : null);
      destino = "/futebol/equipes?ok=1";
    } else if (acao === "excluir_sessao") {
      await excluirSessao(u, String(form.get("id") ?? ""));
      destino = "/futebol?ok=excluida";
    } else return { erro: "Ação inválida." };
  } catch (e) { return { erro: mensagem(e) }; }
  revalidatePath("/", "layout");
  redirect(destino);
}
