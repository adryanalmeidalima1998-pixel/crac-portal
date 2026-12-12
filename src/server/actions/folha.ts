"use server";
import { exigirLegado } from "../finance/escopo-legado";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { calcularLinha, type LinhaEntrada } from "@/lib/folha/edicao";
import { lerValor } from "@/lib/finance/importacao";
import { COMPONENTES, type Componente } from "@/lib/folha/planilha";
import { exigirEdicao } from "../auth";
import { abrirMes, excluirEntrada, excluirLinha, fecharMes, salvarEntrada, salvarLinha } from "../folha/edicao";

export type EstadoFolha = { erro?: string } | null;
const txt = (f: FormData, k: string) => String(f.get(k) ?? "");
const msg = (e: unknown) => (e instanceof Error ? e.message : "Não foi possível salvar. Tente de novo.");
const ok = (e: unknown) => e instanceof Error && !/^(select|insert|update|delete)|violates|syntax/i.test(e.message);

export async function salvarLinhaAction(_: EstadoFolha, f: FormData): Promise<EstadoFolha> {
  let destino = "";
  try {
    const u = await exigirEdicao(); await exigirLegado(u);
    const competencia = txt(f, "competencia");
    const entrada: LinhaEntrada = {
      grupo: txt(f, "grupo"), funcao: txt(f, "funcao"), nome: txt(f, "nome"), remuneracao: txt(f, "remuneracao"),
      desconto: txt(f, "desconto"), antecipacao: txt(f, "antecipacao"), a_pagar: txt(f, "a_pagar"), trct: txt(f, "trct"),
      multa_fgts: txt(f, "multa_fgts"), contrato: txt(f, "contrato"), observacao: txt(f, "observacao"),
      componentes: Object.fromEntries((Object.keys(COMPONENTES) as Componente[]).map((k) => [k, txt(f, `c_${k}`)])),
    };
    const r = calcularLinha(entrada);
    if (!r.ok) return { erro: r.erro };
    const aid=txt(f,"atleta_id");
    if(aid&&(!/^\d+$/.test(aid)||Number(aid)>2147483647||Number(aid)<1))return {erro:"Atleta inválido."};
    await salvarLinha(u, competencia, txt(f, "id") || null, r.linha, f.has("atleta_id")?(aid?Number(aid):null):undefined);
    revalidatePath("/", "layout");
    destino = `/folha?mes=${competencia}#${encodeURIComponent(r.linha.grupo)}`;
  } catch (e) {
    console.error("[folha linha]", e);
    return { erro: ok(e) ? msg(e) : "Não foi possível salvar. Tente de novo." };
  }
  redirect(destino);
}

export async function excluirLinhaAction(f: FormData) {
  const u = await exigirEdicao(); await exigirLegado(u);
  const competencia = await excluirLinha(u, txt(f, "id"));
  revalidatePath("/", "layout");
  redirect(`/folha?mes=${competencia}`);
}

export async function entradaAction(_: EstadoFolha, f: FormData): Promise<EstadoFolha> {
  try {
    const u = await exigirEdicao(); await exigirLegado(u);
    const descricao = txt(f, "descricao").replace(/\s+/g, " ").trim().slice(0, 200);
    const valor = lerValor(txt(f, "valor"));
    if (!descricao) return { erro: "Descreva a entrada." };
    if (valor === null || valor <= 0) return { erro: "Informe um valor maior que zero." };
    await salvarEntrada(u, txt(f, "competencia"), descricao, valor);
    revalidatePath("/", "layout");
    return null;
  } catch (e) {
    return { erro: ok(e) ? msg(e) : "Não foi possível salvar." };
  }
}

export async function excluirEntradaAction(f: FormData) {
  const u = await exigirEdicao(); await exigirLegado(u);
  const competencia = await excluirEntrada(u, txt(f, "id"));
  revalidatePath("/", "layout");
  redirect(`/folha?mes=${competencia}`);
}

export async function abrirMesAction(_: EstadoFolha, f: FormData): Promise<EstadoFolha> {
  let destino = "";
  try {
    const u = await exigirEdicao(); await exigirLegado(u);
    const competencia = txt(f, "competencia");
    const base = txt(f, "base") || null;
    await abrirMes(u, competencia, base, f.get("copiar_entradas") === "1");
    revalidatePath("/", "layout");
    destino = `/folha?mes=${competencia}`;
  } catch (e) {
    return { erro: ok(e) ? msg(e) : "Não foi possível abrir o mês." };
  }
  redirect(destino);
}

export async function fecharMesAction(f: FormData) {
  const fechar = txt(f, "acao") === "fechar";
  // Fechar: quem edita. Reabrir: só o administrador.
  const u = await exigirEdicao(fechar ? "editar" : "admin"); await exigirLegado(u);
  const competencia = txt(f, "competencia");
  await fecharMes(u, competencia, fechar);
  revalidatePath("/", "layout");
  redirect(`/folha?mes=${competencia}`);
}
