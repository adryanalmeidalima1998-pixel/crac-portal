import { NextResponse } from "next/server";
import { registrar, usuarioAtual } from "@/server/auth";
import { csvDisponibilidade, disponibilidade, podeSaude } from "@/server/saude/disponibilidade";

export const dynamic = "force-dynamic";

/**
 * Disponibilidade esportiva (campos mínimos). JSON por padrão; ?formato=csv exporta a mesma lista.
 * Sem a permissão, responde como se a rota não existisse; a comissão recebe só os atletas das suas equipes.
 */
export async function GET(req: Request) {
  const u = await usuarioAtual();
  if (!u) return NextResponse.json({ error: "Sessão expirada. Entre de novo." }, { status: 401 });
  if (!podeSaude(u, "disponibilidade")) return NextResponse.json({ error: "Não encontrado." }, { status: 404 });
  const url = new URL(req.url);
  const equipe = url.searchParams.get("equipe");
  const lista = await disponibilidade(u, { equipe: equipe && /^[0-9a-f-]{36}$/i.test(equipe) ? equipe : null });
  if (url.searchParams.get("formato") === "csv") {
    await registrar(u.id, "saude.disponibilidade.exportar", url.pathname + url.search).catch(() => {});
    return new NextResponse(csvDisponibilidade(lista), {
      headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="disponibilidade.csv"', "Cache-Control": "no-store" },
    });
  }
  return NextResponse.json({ atletas: lista }, { headers: { "Cache-Control": "no-store" } });
}
