"use server";
import { revalidatePath } from "next/cache";
import { usuarioAtual } from "../auth";
import { ErroGerencial } from "../finance/gerencial";
import { conciliarAutomatico, conciliarManual, desfazerLinha, ignorarLinha, importarExtrato, mapearGrupoFolha, orcar } from "../finance/orcamento";

export type Estado = { erro?: string; ok?: string } | null;

const numeroBR = (v: FormDataEntryValue | null) => {
  const s = String(v ?? "").trim();
  return s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s;
};
const txt = (f: FormData, k: string) => String(f.get(k) ?? "");

function mensagem(e: unknown) {
  if (e instanceof ErroGerencial) return e.message;
  if (e && typeof e === "object" && "issues" in e) return (e as { issues: { message: string }[] }).issues[0]?.message ?? "Confira os campos.";
  console.error("[gerencial]", e);
  return "Não foi possível gravar. Tente de novo.";
}

/** Uma ação só para os formulários do gerencial; o campo "acao" escolhe a operação e o servidor confere a permissão. */
export async function gerencialAction(_: Estado, f: FormData): Promise<Estado> {
  try {
    const u = await usuarioAtual();
    if (!u) return { erro: "Sessão expirada. Entre de novo." };
    switch (txt(f, "acao")) {
      case "orcar": {
        const r = await orcar(u, {
          entidade_id: txt(f, "entidade_id"), centro_custo_id: txt(f, "centro_custo_id"), natureza_id: txt(f, "natureza_id"),
          de: txt(f, "de"), ate: txt(f, "ate") || txt(f, "de"), valor: numeroBR(f.get("valor")) as unknown as number, observacao: txt(f, "observacao"),
        });
        revalidatePath("/financeiro/orcamento");
        return { ok: r.alterados ? `Orçamento gravado em ${r.alterados} mês(es).` : "Nada mudou: o valor já era esse." };
      }
      case "mapear_folha":
        await mapearGrupoFolha(u, { grupo: txt(f, "grupo"), entidade_id: txt(f, "entidade_id"), centro_custo_id: txt(f, "centro_custo_id"), natureza_id: txt(f, "natureza_id") });
        revalidatePath("/financeiro/custos");
        return { ok: "Grupo ligado ao centro de custo." };
      case "importar_extrato": {
        const arq = f.get("arquivo");
        if (!(arq instanceof File) || !arq.size) return { erro: "Escolha o arquivo do extrato (OFX ou CSV)." };
        if (arq.size > 5_000_000) return { erro: "Arquivo grande demais (máximo 5 MB)." };
        const buf = Buffer.from(await arq.arrayBuffer());
        let texto = buf.toString("utf8");
        if (texto.includes("�")) texto = buf.toString("latin1");
        const r = await importarExtrato(u, txt(f, "conta_id"), arq.name, texto);
        const auto = await conciliarAutomatico(u, txt(f, "conta_id"));
        revalidatePath("/financeiro/conciliacao");
        return { ok: `${r.lidas} linha(s) lida(s), ${r.novas} nova(s)${r.repetidas ? `, ${r.repetidas} já existiam` : ""}. ${auto.conciliadas} conciliada(s) automaticamente.` };
      }
      case "auto": {
        const r = await conciliarAutomatico(u, txt(f, "conta_id"));
        revalidatePath("/financeiro/conciliacao");
        return { ok: `${r.conciliadas} linha(s) conciliada(s).` };
      }
      case "conciliar":
        await conciliarManual(u, txt(f, "linha_id"), txt(f, "lancamento_id"));
        revalidatePath("/financeiro/conciliacao");
        return { ok: "Linha conciliada." };
      case "ignorar":
        await ignorarLinha(u, txt(f, "linha_id"), txt(f, "motivo"));
        revalidatePath("/financeiro/conciliacao");
        return { ok: "Linha marcada como fora da conciliação." };
      case "desfazer":
        await desfazerLinha(u, txt(f, "linha_id"));
        revalidatePath("/financeiro/conciliacao");
        return { ok: "Linha voltou para pendente." };
      default:
        return { erro: "Ação desconhecida." };
    }
  } catch (e) {
    return { erro: mensagem(e) };
  }
}
