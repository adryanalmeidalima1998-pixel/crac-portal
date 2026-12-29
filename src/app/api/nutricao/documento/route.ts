import { exigirArea } from "@/server/auth";
import { documento } from "@/server/nutricao/semana";
export async function GET(req: Request) {
  const u = await exigirArea("nutricao"),
    p = new URL(req.url).searchParams;
  const pdf = await documento(
    u,
    p.get("tipo") ?? "",
    Number(p.get("id")),
  ).catch(() => null);
  if (!pdf) return new Response(null, { status: 404 });
  return new Response(Uint8Array.from(Buffer.from(pdf, "base64")), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition":
        'attachment; filename="CRAC-' + p.get("tipo") + '.pdf"',
      "Cache-Control": "no-store, private",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
}
