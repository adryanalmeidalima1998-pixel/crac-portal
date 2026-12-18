import { baixar } from "@/server/fiscal/arquivos";
import { usuarioAtual } from "@/server/auth";
export async function GET(req: Request) {
  try {
    const u = await usuarioAtual();
    if (u) return await baixar(u, new URL(req.url).searchParams);
  } catch {}
  return new Response("Link expirado ou indisponível. Atualize a página.", {
    status: 403,
  });
}
