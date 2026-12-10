"use server";
import { revalidatePath } from "next/cache";
import { usuarioAtual } from "../auth";
import { avancarNumeracao, ErroConfig, salvarTemporada, TemporadaForm } from "../configuracao";

export type Estado = { erro?: string; ok?: string } | null;
const txt = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

/** Formulários de Configurações; cada operação confere a permissão no servidor (cfg.config). */
export async function configAction(_: Estado, f: FormData): Promise<Estado> {
  try {
    const u = await usuarioAtual();
    if (!u) return { erro: "Sessão expirada. Entre de novo." };
    switch (txt(f, "acao")) {
      case "temporada": {
        const p = TemporadaForm.safeParse({ ano: txt(f, "ano"), nome: txt(f, "nome"), inicio: txt(f, "inicio"), fim: txt(f, "fim"), atual: f.get("atual") === "on" });
        if (!p.success) return { erro: p.error.issues[0]?.message ?? "Confira os campos." };
        await salvarTemporada(u, p.data);
        revalidatePath("/", "layout");
        return { ok: `Temporada ${p.data.ano} salva.` };
      }
      case "numeracao":
        await avancarNumeracao(u, txt(f, "prefixo"), Number(txt(f, "ano")), Number(txt(f, "ultimo")), txt(f, "motivo"));
        revalidatePath("/configuracoes/numeracao");
        return { ok: "Numeração atualizada." };
      default:
        return { erro: "Ação desconhecida." };
    }
  } catch (e) {
    if (e instanceof ErroConfig) return { erro: e.message };
    console.error("[config]", e);
    return { erro: "Não foi possível gravar. Tente de novo." };
  }
}
