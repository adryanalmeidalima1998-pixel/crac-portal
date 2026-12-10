import { renderToBuffer, type DocumentProps } from "@react-pdf/renderer";
import { createElement, type ReactElement } from "react";
import { registrar, usuarioAtual } from "@/server/auth";
import { obterMontagem, podeVerMontagem } from "@/server/futebol/montagem";
import { geradoEm } from "@/server/pdf/dados";
import { MontagemPdf } from "@/server/pdf/montagem";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** PDF da montagem do elenco (presidência, executivo e administrador). */
export async function GET(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const u = await usuarioAtual();
  if (!u) return new Response("Entre no portal.", { status: 401 });
  if (!podeVerMontagem(u)) return new Response("Não encontrado.", { status: 404 });
  const m = await obterMontagem(u, (await ctx.params).id);
  if (!m) return new Response("Não encontrado.", { status: 404 });
  const doc = createElement(MontagemPdf, { m, gerado: geradoEm() }) as unknown as ReactElement<DocumentProps>;
  const buf = await renderToBuffer(doc);
  await registrar(u.id, "futebol.montagem_pdf", m.nome);
  const nome = `montagem-elenco-${m.temporada}.pdf`;
  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${new URL(request.url).searchParams.get("baixar") ? "attachment" : "inline"}; filename="${nome}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
