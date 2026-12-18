"use server";
import { revalidatePath } from "next/cache";
import { usuarioAtual } from "../auth";
import { operar } from "../fornecedores/gestao";
import { ErroFornecedor } from "../fornecedores/regras";
export async function acaoFornecedor(_: unknown, f: FormData) {
  try {
    const u = await usuarioAtual();
    if (!u) throw new ErroFornecedor("Sessão inválida.");
    await operar(u, f);
    revalidatePath("/compras/fornecedores");
    return { ok: "Registro salvo.", erro: "" };
  } catch (e) {
    return {
      erro:
        e instanceof ErroFornecedor
          ? e.message
          : "Confira os campos, arquivos e datas.",
      ok: "",
    };
  }
}
