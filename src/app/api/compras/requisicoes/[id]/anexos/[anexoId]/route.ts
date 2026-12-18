import {validarLinkAnexo} from "@/server/fiscal/arquivos"
import { usuarioAtual } from "@/server/auth";
import { lerAnexo } from "@/server/compras/requisicoes";

export const dynamic = "force-dynamic";

/** Download do anexo: só para quem enxerga a requisição. */
export async function GET(req: Request, ctx: { params: Promise<{ id: string; anexoId: string }> }) {
  const u = await usuarioAtual();
  if (!u) return new Response("Entre no portal.", { status: 401 });
  const { id, anexoId } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(anexoId)) return new Response("Não encontrado.", { status: 404 });
  if(!validarLinkAnexo(new URL(req.url).searchParams,anexoId,u.id))return new Response("Atualize a página para renovar o link.",{status:403})
  const a = await lerAnexo(u, id, anexoId);
  if (!a) return new Response("Não encontrado.", { status: 404 });
  return new Response(new Uint8Array(a.conteudo), {
    headers: {
      "Content-Type": a.mime,
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(a.nome)}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
