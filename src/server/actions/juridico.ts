"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { usuarioAtual } from "../auth";
import {
  anexar, ativarContrato, lerArquivos, atualizarContrato, ContratoEntrada, criarContrato, dadosDoModelo, enviarModelo, ErroContrato, executarAcao, gerarVersao,
  processarAtivacoes, salvarTipo,
} from "../juridico/contratos";
import { validarModelo } from "../juridico/documentos";
import { transaction, one } from "../db";

export type Estado = { erro?: string; ok?: string } | null;

async function eu() {
  const u = await usuarioAtual();
  if (!u) throw new ErroContrato("Sessão expirada. Entre de novo.");
  return u;
}
function mensagem(e: unknown) {
  if (e instanceof ErroContrato) return e.message;
  console.error("[juridico]", e);
  return "Não foi possível gravar. Tente de novo.";
}

export async function salvarContratoAction(_: Estado, form: FormData): Promise<Estado> {
  let id: string;
  try {
    const u = await eu();
    let dados: Record<string, unknown> = {};
    try { dados = JSON.parse(String(form.get("dados_json") ?? "{}")); } catch { dados = {}; }
    const p = ContratoEntrada.safeParse({ ...dados, chave_envio: form.get("chave_envio") });
    if (!p.success) return { erro: p.error.issues[0]?.message ?? "Confira os campos." };
    const existente = String(form.get("id") ?? "");
    if (existente) {
      await atualizarContrato(u, existente, p.data, String(form.get("comentario") ?? "").trim() || null);
      id = existente;
    } else id = (await criarContrato(u, p.data, await lerArquivos(form.getAll("anexos") as File[]))).id;
  } catch (e) {
    return { erro: mensagem(e) };
  }
  revalidatePath("/", "layout");
  redirect(`/juridico/contratos/${id}?ok=minuta`);
}

export async function acaoContratoAction(_: Estado, form: FormData): Promise<Estado> {
  const id = String(form.get("id") ?? "");
  const acao = String(form.get("acao") ?? "");
  let extra = "";
  try {
    const u = await eu();
    const chave = z.string().uuid().safeParse(form.get("chave")).data ?? null;
    if (acao === "gerar_versao") await gerarVersao(u, id, String(form.get("motivo") ?? "").trim() || null);
    else if (acao === "ativar") {
      const r = await ativarContrato(u, id);
      extra = `&parcelas=${r.parcelas_criadas}&reaproveitadas=${r.reaproveitadas}&situacao=${r.situacao}`;
    } else if (["enviar_revisao", "devolver", "revisar", "aprovar", "assinar", "cancelar"].includes(acao)) {
      const r = await executarAcao(u, id, acao as "enviar_revisao", { motivo: String(form.get("motivo") ?? ""), data_assinatura: String(form.get("data_assinatura") ?? "") || null, chave });
      if (r.repetido) extra = "&repetido=1";
      const at = r.ativacao as { situacao?: string; titulo?: string | null; motivo?: string | null; aplicado?: boolean } | null;
      if (at?.situacao) extra += `&situacao=${at.situacao}${at.titulo ? `&titulo=${encodeURIComponent(at.titulo)}` : ""}${at.motivo ? `&motivo=${encodeURIComponent(at.motivo)}` : ""}`;
      if (at && "aplicado" in at) extra += `&aplicado=${at.aplicado ? 1 : 0}`;
    } else return { erro: "Ação inválida." };
  } catch (e) {
    return { erro: mensagem(e) };
  }
  revalidatePath("/", "layout");
  redirect(`/juridico/contratos/${id}?ok=${acao}${extra}`);
}

export async function anexarContratoAction(_: Estado, form: FormData): Promise<Estado> {
  const id = String(form.get("id") ?? "");
  try {
    await anexar(await eu(), id, form.get("arquivo") as File, String(form.get("descricao") ?? "").trim() || null);
  } catch (e) {
    return { erro: mensagem(e) };
  }
  revalidatePath(`/juridico/contratos/${id}`);
  return { ok: "Anexo incluído. Ele entra na próxima versão gerada da minuta." };
}

export async function processarAtivacoesAction(_: Estado): Promise<Estado> {
  try {
    const r = await processarAtivacoes(await eu());
    revalidatePath("/", "layout");
    const ativados = r.filter((x) => x.situacao === "ativado").length;
    return { ok: `${r.length} contrato(s) verificados, ${ativados} ativado(s) no financeiro.` };
  } catch (e) {
    return { erro: mensagem(e) };
  }
}

export async function enviarModeloAction(_: Estado, form: FormData): Promise<Estado> {
  try {
    const u = await eu();
    const tipo = String(form.get("tipo_id") ?? "");
    // Exemplo para conferir o modelo: os dados da minuta mais recente do tipo (ou um contrato fictício só para a conferência).
    const ultimo = await one<{ id: string; versao_atual: number }>("SELECT id, versao_atual FROM jur_contratos WHERE tipo_id = $1 ORDER BY criado_em DESC LIMIT 1", [tipo]);
    const exemplo = ultimo ? await transaction((c) => dadosDoModelo(c, ultimo.id, Math.max(1, ultimo.versao_atual))) : EXEMPLO;
    const r = await enviarModelo(u, tipo, form.get("arquivo") as File, (b) => validarModelo(b, exemplo));
    revalidatePath("/juridico/modelos");
    return { ok: `Modelo versão ${r.versao} ativo. Campos usados: ${r.campos.filter((c) => !c.startsWith("/")).join(", ")}.` };
  } catch (e) {
    return { erro: mensagem(e) };
  }
}
const EXEMPLO = {
  numero: "CT-0000-0000", versao: 1, situacao_documento: "EXEMPLO", tipo: "Exemplo", especie: "Contrato", especie_titulo: "CONTRATO", contrato_inicial: "", data_efeito: "",
  clube_nome: "Clube", clube_cnpj: "a informar", clube_papel: "Parte", parte_nome: "Parte", parte_documento: "-", parte_papel: "Parte",
  partes: [{ nome: "Parte", documento: "-", papel: "Parte", representante: "", endereco: "" }], objeto: "Objeto", vigencia_inicio: "01/01/2027", vigencia_fim: "31/12/2027",
  valor_total: "R$ 1,00", valor_total_extenso: "um real", parcelas_qtd: 1, valor_parcela: "R$ 1,00", primeiro_vencimento: "01/01/2027", periodicidade: "mensal",
  forma_pagamento: "-", reajuste: "-", foro: "Catalão/GO", clausulas_especificas: "-", anexos: [], cidade: "Catalão/GO", data_geracao: "01/01/2027",
};

const TipoForm = z.object({
  condicao_ativacao: z.enum(["assinatura", "inicio_vigencia", "manual"]),
  regra_aditivo: z.enum(["substituir_abertas", "somar_novas"]),
  natureza_id: z.string().uuid().optional().nullable().or(z.literal("")).transform((v) => v || null),
  centro_custo_id: z.string().uuid().optional().nullable().or(z.literal("")).transform((v) => v || null),
});
export async function salvarTipoAction(_: Estado, form: FormData): Promise<Estado> {
  try {
    const p = TipoForm.safeParse(Object.fromEntries(form));
    if (!p.success) return { erro: p.error.issues[0]?.message ?? "Confira os campos." };
    await salvarTipo(await eu(), String(form.get("id") ?? ""), p.data);
    revalidatePath("/juridico/tipos");
    return { ok: "Regras do tipo salvas." };
  } catch (e) {
    return { erro: mensagem(e) };
  }
}
