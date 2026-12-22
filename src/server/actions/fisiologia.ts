"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { usuarioAtual } from "../auth";
import { ErroFis } from "../fisiologia/comum";
import { confirmarGps, descartarPrevia, excluirSessaoGps, PreviaGps, previaGps } from "../fisiologia/gps";
import { BemEstarEntrada, confirmarPlanilha, previaPlanilha, registrarBemEstar } from "../fisiologia/bemestar";
import { atualizarFormularioCrac, enviosDoFormulario } from "../fisiologia/formulario-crac";
import { MaturacaoEntrada, salvarMaturacao } from "../fisiologia/maturacao";
import { ErroSaude } from "../saude/disponibilidade";
import { cancelarConsumo, confirmarConsumo, ConsumoEntrada, criarConsumo, definirLocalDm } from "../saude/consumos";

export type Estado = { erro?: string; ok?: string } | null;
async function eu() {
  const u = await usuarioAtual();
  if (!u) throw new ErroFis("Sessão expirada. Entre de novo.");
  return u;
}
function mensagem(e: unknown) {
  if (e instanceof ErroFis || e instanceof ErroSaude) return e.message;
  console.error("[fisiologia]", e);
  return "Não foi possível gravar. Tente de novo.";
}
const campos = (form: FormData) => Object.fromEntries([...form.entries()].filter(([, v]) => typeof v === "string")) as Record<string, string>;
const json = (form: FormData) => { try { return JSON.parse(String(form.get("dados_json") ?? "{}")); } catch { return {}; } };

export async function conferirEnviosAction(id: number, dia: string, momento: "pre" | "pos") {
  try {
    const envios = await enviosDoFormulario(await eu(), id, dia, momento);
    return { envios };
  } catch (erro) {
    return { erro: erro instanceof ErroFis ? erro.message : "Não foi possível conferir os envios na origem." };
  }
}

async function lerArquivo(form: FormData) {
  const f = form.get("arquivo");
  if (!(f instanceof File) || !f.size) throw new ErroFis("Escolha o arquivo CSV.");
  if (f.size > 5_000_000) throw new ErroFis("Arquivo grande demais (até 5 MB).");
  const buf = Buffer.from(await f.arrayBuffer());
  let texto = buf.toString("utf8");
  if (texto.includes("�")) texto = buf.toString("latin1"); // exportação do Excel em ANSI
  return { nome: f.name || "arquivo.csv", texto };
}

/** Mapa nome da fonte -> atleta escolhido na prévia (campos nome_N e atleta_N). */
function mapaDaPrevia(form: FormData) {
  const m: Record<string, string> = {};
  for (const [k, v] of form.entries()) {
    const x = k.match(/^nome_(\d+)$/);
    if (x && typeof v === "string") m[v] = String(form.get(`atleta_${x[1]}`) ?? "");
  }
  return m;
}

export async function importarGpsAction(_: Estado, form: FormData): Promise<Estado> {
  let id: string;
  try {
    const p = PreviaGps.safeParse(campos(form));
    if (!p.success) return { erro: p.error.issues[0]?.message ?? "Confira os campos." };
    const a = await lerArquivo(form);
    id = await previaGps(await eu(), a.nome, a.texto, p.data);
  } catch (e) { return { erro: mensagem(e) }; }
  redirect(`/fisiologia/importar/${id}`);
}

export async function importarPlanilhaAction(_: Estado, form: FormData): Promise<Estado> {
  let id: string;
  try {
    const a = await lerArquivo(form);
    id = await previaPlanilha(await eu(), a.nome, a.texto);
  } catch (e) { return { erro: mensagem(e) }; }
  redirect(`/fisiologia/bem-estar/importar/${id}`);
}

export async function consumoAction(_: Estado, form: FormData): Promise<Estado> {
  let id: string;
  try {
    const p = ConsumoEntrada.safeParse({ ...json(form), chave_envio: form.get("chave_envio") });
    if (!p.success) return { erro: p.error.issues[0]?.message ?? "Confira os campos." };
    id = await criarConsumo(await eu(), p.data);
  } catch (e) { return { erro: mensagem(e) }; }
  revalidatePath("/", "layout");
  redirect(`/dm/materiais?ok=criado&id=${id}`);
}

/** Ações da Fisiologia e dos materiais do DM (campo oculto "acao"). */
export async function fisAction(_: Estado, form: FormData): Promise<Estado> {
  const acao = String(form.get("acao") ?? "");
  let destino = "/fisiologia";
  try {
    const u = await eu();
    const f = campos(form);
    if (acao === "confirmar_gps") {
      const r = await confirmarGps(u, f.id, mapaDaPrevia(form), { fut_sessao_id: f.fut_sessao_id || null, fut_jogo_id: f.fut_jogo_id || null });
      destino = `/fisiologia/sessoes/${r.sessao_id}?ok=${r.repetido ? "ja" : "importada"}`;
    } else if (acao === "descartar") {
      await descartarPrevia(u, f.id);
      destino = f.tipo === "bem_estar" ? "/fisiologia/bem-estar?ok=descartada" : "/fisiologia/importar?ok=descartada";
    } else if (acao === "excluir_sessao") {
      await excluirSessaoGps(u, f.id, f.motivo ?? "");
      destino = "/fisiologia?ok=excluida";
    } else if (acao === "confirmar_planilha") {
      const r = await confirmarPlanilha(u, f.id, mapaDaPrevia(form));
      destino = `/fisiologia/bem-estar?ok=${r.repetido ? "ja" : "importada"}&n=${r.gravadas}`;
    } else if (acao === "atualizar_formulario_crac") {
      const estado = await atualizarFormularioCrac(u, true);
      if (!estado) return { erro: "Fonte do formulário indisponível." };
      if (!estado.consultou) return { erro: "Consulta recente ou em andamento. Aguarde alguns segundos e atualize novamente." };
      const qs = new URLSearchParams();
      if (f.data && /^\d{4}-\d{2}-\d{2}$/.test(f.data)) qs.set("data", f.data);
      if (f.equipe && /^[a-f\d-]{36}$/i.test(f.equipe)) qs.set("equipe", f.equipe);
      if (["pre","pos","dor"].includes(f.aba)) qs.set("aba", f.aba);
      if (["respondidos","sem-pre","apto","atencao","critico"].includes(f.status)) qs.set("status", f.status);
      if (f.dorAlta === "1") qs.set("dorAlta", "1");
      destino = `/fisiologia/bem-estar?${qs}`;
    } else if (acao === "bem_estar") {
      const p = BemEstarEntrada.safeParse(f);
      if (!p.success) return { erro: p.error.issues[0]?.message ?? "Confira os campos." };
      await registrarBemEstar(u, p.data);
      destino = `/fisiologia/bem-estar?data=${p.data.data}&ok=registrado`;
    } else if (acao === "maturacao") {
      const p = MaturacaoEntrada.safeParse(f);
      if (!p.success) return { erro: p.error.issues[0]?.message ?? "Confira os campos." };
      const id = await salvarMaturacao(u, p.data);
      destino = `/fisiologia/maturacao/${id}?ok=1`;
    } else if (acao === "consumo_confirmar") {
      const r = await confirmarConsumo(u, f.id);
      destino = `/dm/materiais?ok=${r.repetido ? "ja" : "confirmado"}`;
    } else if (acao === "consumo_cancelar") {
      await cancelarConsumo(u, f.id, f.motivo ?? "");
      destino = "/dm/materiais?ok=cancelado";
    } else if (acao === "local_dm") {
      await definirLocalDm(u, f.local_id);
      destino = "/dm/materiais?ok=local";
    } else return { erro: "Ação inválida." };
  } catch (e) { return { erro: mensagem(e) }; }
  revalidatePath("/", "layout");
  redirect(destino);
}
