import { usuarioAtual } from "@/server/auth";
import { permite } from "@/lib/permissoes";
import { one } from "@/server/db";
import { z } from "zod";
export async function GET(
  _: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const u = await usuarioAtual(),
    { id } = await params;
  if (
    !u ||
    !permite(u.perfil, "rh.operacao", "cadastrar") ||
    !z.uuid().safeParse(id).success
  )
    return new Response(null, { status: 404 });
  const r = await one<{ arquivo: Buffer }>(
    "SELECT arquivo FROM rh_documentos WHERE id=$1",
    [id],
  );
  return r
    ? new Response(new Uint8Array(r.arquivo), {
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": 'attachment; filename="documento.pdf"',
          "Cache-Control": "private, no-store",
        },
      })
    : new Response(null, { status: 404 });
}
