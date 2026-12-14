import { usuarioAtual } from "@/server/auth";
import { atletasFis, podeFis } from "@/server/fisiologia/comum";
import { idAtletaValido } from "@/lib/futebol/ficha-atleta";
import { one } from "@/server/db";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await usuarioAtual();
  if (!u) return new Response("Sessão expirada.", { status: 401 });
  if (!podeFis(u, "fisiologia")) return new Response("Não encontrado.", { status: 404 });
  const raw = (await params).id;
  const id = Number(raw);
  if (!/^\d+$/.test(raw) || !idAtletaValido(id)) return new Response("Não encontrado.", { status: 404 });
  const escopo = await atletasFis(u);
  if (escopo !== null && !escopo.includes(id)) return new Response("Não encontrado.", { status: 404 });
  const foto = await one<{ mime: string; dados: Buffer }>(
    "SELECT p.mime, p.dados FROM squad s JOIN player_photos p ON p.id=s.foto_id WHERE s.id=$1", [id]);
  if (!foto) return new Response("Não encontrado.", { status: 404 });
  return new Response(new Uint8Array(foto.dados), {
    headers: { "Content-Type": foto.mime, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
  });
}
