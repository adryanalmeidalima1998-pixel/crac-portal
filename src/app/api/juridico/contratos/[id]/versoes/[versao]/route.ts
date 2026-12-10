import { renderToBuffer, type DocumentProps } from "@react-pdf/renderer";
import { createElement, type ReactElement } from "react";
import { registrar, usuarioAtual } from "@/server/auth";
import { lerVersao } from "@/server/juridico/contratos";
import { blocosDoDocx } from "@/server/juridico/documentos";
import { geradoEm } from "@/server/pdf/dados";
import { MinutaPdf } from "@/server/pdf/minuta";
import { STATUS_CONTRATO } from "@/lib/juridico/contratos";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Word ou PDF de uma versão da minuta. Mesmo acesso da tela: quem não vê o contrato recebe 404. */
export async function GET(request: Request, ctx: { params: Promise<{ id: string; versao: string }> }) {
  const u = await usuarioAtual();
  if (!u) return new Response("Entre no portal.", { status: 401 });
  const { id, versao } = await ctx.params;
  const v = await lerVersao(u, id, Number(versao));
  if (!v) return new Response("Não encontrado.", { status: 404 });
  const formato = new URL(request.url).searchParams.get("formato") === "pdf" ? "pdf" : "docx";
  const nome = `${v.contrato.numero}-v${versao}`;
  await registrar(u.id, `contrato.${formato}`, v.contrato.numero, { versao: Number(versao) });
  if (formato === "docx")
    return new Response(new Uint8Array(v.docx), { headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "Content-Disposition": `attachment; filename="${nome}.docx"`, "Cache-Control": "private, no-store",
    } });
  const { blocos } = blocosDoDocx(v.docx);
  const situacao = Number(versao) === v.contrato.versao_atual ? STATUS_CONTRATO[v.contrato.situacao].nome : "Versão anterior";
  const doc = createElement(MinutaPdf, { numero: v.contrato.numero, versao: Number(versao), situacao, blocos, gerado: geradoEm(), demonstracao: v.modelo_origem === "demonstracao" }) as unknown as ReactElement<DocumentProps>;
  return new Response(new Uint8Array(await renderToBuffer(doc)), { headers: {
    "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${nome}.pdf"`, "Cache-Control": "private, no-store",
  } });
}
