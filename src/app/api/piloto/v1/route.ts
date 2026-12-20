import { sessaoDoPortal } from "@/server/auth";
import { ensaiar } from "@/server/governanca/piloto";
import { Falha } from "@/server/fiscal/arquivos";
export async function POST(req: Request) {
  const responder = (obj: unknown, status = 200) =>
    Response.json(obj, {
      status,
      headers: { "Cache-Control": "private, no-store" },
    });
  const u = await sessaoDoPortal();
  if (!u || u.trocar_senha)
    return responder({ erro: "Sessão indisponível." }, 401);
  if (
    req.headers.get("origin") !== new URL(req.url).origin ||
    req.headers.get("content-type") !== "application/json"
  )
    return responder({ erro: "Origem ou formato inválido." }, 403);
  if (!req.body) return responder({ erro: "Arquivo ausente." }, 400);
  const reader = req.body.getReader(),
    chunks: Buffer[] = [];
  let size = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 32768) {
        await reader.cancel();
        return responder({ erro: "Limite de 32 KiB." }, 413);
      }
      chunks.push(Buffer.from(value));
    }
    const entrada = JSON.parse(Buffer.concat(chunks).toString());
    return responder(
      await ensaiar(u, entrada, req.headers.get("x-confirmar") || undefined),
    );
  } catch (err) {
    return responder(
      {
        erro:
          err instanceof Falha
            ? err.message
            : "Confira o formato e os campos do arquivo.",
      },
      422,
    );
  }
}
