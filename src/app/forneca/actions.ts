"use server";
import { headers } from "next/headers";
import { executarPublico, type Retorno } from "@/server/fornecedores/portal";
import { ErroFornecedor } from "@/server/fornecedores/regras";
export async function pedido(_: Retorno, f: FormData): Promise<Retorno> {
  try {
    const h = await headers();
    return await executarPublico(
      f,
      process.env.VERCEL
        ? (h.get("x-vercel-forwarded-for") ?? "local")
        : "local",
    );
  } catch (e) {
    return {
      ...(f.get("op") === "anexar" ? _ : {}),
      aviso: undefined,
      erro:
        e instanceof ErroFornecedor
          ? e.message
          : "Falha ao registrar. Tente novamente mais tarde.",
    };
  }
}
