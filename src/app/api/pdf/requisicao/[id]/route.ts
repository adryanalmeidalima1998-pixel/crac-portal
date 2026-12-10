import { renderToBuffer, type DocumentProps } from "@react-pdf/renderer";
import { createElement, type ReactElement } from "react";
import { registrar, usuarioAtual } from "@/server/auth";
import { obterRequisicao } from "@/server/compras/requisicoes";
import { geradoEm } from "@/server/pdf/dados";
import { RequisicaoPdf } from "@/server/pdf/requisicao";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** PDF numerado da requisição: mesmo controle de acesso da tela (quem não vê a requisição recebe 404). */
export async function GET(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const u = await usuarioAtual();
  if (!u) return new Response("Entre no portal.", { status: 401 });
  const r = await obterRequisicao(u, (await ctx.params).id);
  if (!r) return new Response("Não encontrado.", { status: 404 });
  const doc = createElement(RequisicaoPdf, { r, gerado: geradoEm() }) as unknown as ReactElement<DocumentProps>;
  const buf = await renderToBuffer(doc);
  await registrar(u.id, "requisicao.pdf", r.numero);
  const nome = `requisicao-${r.numero}.pdf`;
  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${new URL(request.url).searchParams.get("baixar") ? "attachment" : "inline"}; filename="${nome}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
