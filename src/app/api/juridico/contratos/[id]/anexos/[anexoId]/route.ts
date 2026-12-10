import { usuarioAtual } from "@/server/auth";
import { lerAnexo } from "@/server/juridico/contratos";

export const dynamic = "force-dynamic";

export async function GET(_: Request, ctx: { params: Promise<{ id: string; anexoId: string }> }) {
  const u = await usuarioAtual();
  if (!u) return new Response("Entre no portal.", { status: 401 });
  const { id, anexoId } = await ctx.params;
  const a = await lerAnexo(u, id, anexoId);
  if (!a) return new Response("Não encontrado.", { status: 404 });
  return new Response(new Uint8Array(a.conteudo), { headers: {
    "Content-Type": a.mime, "Content-Disposition": `attachment; filename="${encodeURIComponent(a.nome)}"`, "Cache-Control": "private, no-store",
  } });
}
