import { createElement, type ReactElement } from "react";
import { renderToBuffer, type DocumentProps } from "@react-pdf/renderer";
import { usuarioAtual, registrar } from "@/server/auth";
import { ficha, competencia } from "@/server/perfil-atleta";
import { geradoEm } from "@/server/pdf/dados";
import { PerfilAtletaPdf } from "@/server/pdf/perfil-atleta";
export const dynamic = "force-dynamic";
export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const u = await usuarioAtual();
  if (!u) return new Response(null, { status: 401 });
  const id = Number((await params).id),
    mes = competencia(new URL(req.url).searchParams.get("mes") ?? undefined);
  const r = mes ? await ficha(u, id, mes) : null;
  if (!r) return new Response(null, { status: 404 });
  const doc = createElement(PerfilAtletaPdf, {
    r,
    gerado: geradoEm(),
  }) as unknown as ReactElement<DocumentProps>;
  const pdf = await renderToBuffer(doc);
  await registrar(u.id, "atleta.pdf", String(id), { competencia: mes });
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="CRAC-atleta-${id}-${mes}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
