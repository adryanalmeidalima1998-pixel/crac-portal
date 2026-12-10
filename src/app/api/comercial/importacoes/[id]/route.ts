import { usuarioAtual } from "@/server/auth";
import { arquivoImportacao, ErroCrm } from "@/server/comercial/crm";

export const dynamic = "force-dynamic";

/** Arquivo original do lote, como foi enviado. */
export async function GET(_: Request, ctx: { params: Promise<{ id: string }> }) {
  const u = await usuarioAtual();
  if (!u) return new Response("Entre no portal.", { status: 401 });
  try {
    const a = await arquivoImportacao(u, (await ctx.params).id);
    if (!a) return new Response("Não encontrado.", { status: 404 });
    const tipo = a.arquivo.toLowerCase().endsWith(".csv") ? "text/csv" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    return new Response(new Uint8Array(a.conteudo), { headers: { "Content-Type": tipo, "Content-Disposition": `attachment; filename="${encodeURIComponent(a.arquivo)}"`, "Cache-Control": "private, no-store" } });
  } catch (e) {
    if (e instanceof ErroCrm) return new Response("Não encontrado.", { status: 404 });
    throw e;
  }
}
