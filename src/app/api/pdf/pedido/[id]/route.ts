import { renderToBuffer, type DocumentProps } from "@react-pdf/renderer";
import { createElement, type ReactElement } from "react";
import { registrar, usuarioAtual } from "@/server/auth";
import { obterPedido } from "@/server/compras/pedidos";
import { geradoEm } from "@/server/pdf/dados";
import { PedidoPdf } from "@/server/pdf/pedido";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** PDF numerado do pedido: mesmo controle de acesso da tela (quem não vê o pedido recebe 404). */
export async function GET(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const u = await usuarioAtual();
  if (!u) return new Response("Entre no portal.", { status: 401 });
  const r = await obterPedido(u, (await ctx.params).id);
  if (!r||!["aprovado","enviado"].includes(r.status)) return new Response("Não encontrado.", { status: 404 });
  const doc = createElement(PedidoPdf, { p: r, gerado: geradoEm() }) as unknown as ReactElement<DocumentProps>;
  const buf = await renderToBuffer(doc);
  await registrar(u.id, "pedido.pdf", r.numero);
  const nome = `pedido-${r.numero}.pdf`;
  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${new URL(request.url).searchParams.get("baixar") ? "attachment" : "inline"}; filename="${nome}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
