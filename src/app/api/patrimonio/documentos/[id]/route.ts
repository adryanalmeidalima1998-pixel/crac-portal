import { NextResponse } from "next/server";
import { usuarioAtual } from "@/server/auth";
import { arquivoDocumento } from "@/server/patrimonio/imoveis";

export const dynamic = "force-dynamic";

/** Arquivo de um documento do imóvel, só para quem vê o Patrimônio da entidade do imóvel. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await usuarioAtual();
  if (!u) return NextResponse.json({ error: "Sessão expirada." }, { status: 401 });
  const a = await arquivoDocumento(u, (await params).id);
  if (!a) return NextResponse.json({ error: "Não encontrado." }, { status: 404 });
  return new NextResponse(new Uint8Array(a.arquivo), {
    headers: {
      "Content-Type": a.mime, "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(a.arquivo_nome)}`,
      "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
    },
  });
}
