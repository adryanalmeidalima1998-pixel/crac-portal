import { usuarioAtual } from "@/server/auth";
import { arquivoModelo, modeloDemonstracaoDoTipo } from "@/server/juridico/contratos";

export const dynamic = "force-dynamic";
const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

/** Modelo enviado (id) ou o de demonstração de um tipo (demo-<codigo>), para o jurídico baixar e adaptar. */
export async function GET(_: Request, ctx: { params: Promise<{ id: string }> }) {
  const u = await usuarioAtual();
  if (!u || !["juridico", "admin", "presidencia"].includes(u.perfil)) return new Response("Não encontrado.", { status: 404 });
  const { id } = await ctx.params;
  if (id.startsWith("demo-")) {
    const d = await modeloDemonstracaoDoTipo(id.slice(5));
    if (!d) return new Response("Não encontrado.", { status: 404 });
    return new Response(new Uint8Array(d.arquivo), { headers: { "Content-Type": DOCX, "Content-Disposition": `attachment; filename="modelo-demonstracao-${d.tipo.codigo}.docx"` } });
  }
  const m = await arquivoModelo(u, id);
  if (!m) return new Response("Não encontrado.", { status: 404 });
  return new Response(new Uint8Array(m.arquivo), { headers: { "Content-Type": DOCX, "Content-Disposition": `attachment; filename="${encodeURIComponent(m.nome)}"` } });
}
