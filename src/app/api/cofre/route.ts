import { usuarioAtual } from "@/server/auth";
import { ler } from "@/server/governanca/base";
export async function GET(req: Request) {
  try {
    const u = await usuarioAtual();
    if (u) return await ler(u, new URL(req.url).searchParams);
  } catch {}
  return new Response("Acesso indisponível ou expirado.", { status: 403 });
}
