import { usuarioAtual } from "@/server/auth";
import { idsEntidades } from "@/server/entidades";
import { transaction } from "@/server/db";
import { gerarPacote } from "@/server/governanca/minutas";
import { evento, sha } from "@/server/governanca/base";
import { z } from "zod";
export async function GET(req: Request) {
  const u = await usuarioAtual(),
    id = z.uuid().safeParse(new URL(req.url).searchParams.get("id"));
  if (
    !id.success ||
    !u ||
    u.trocar_senha ||
    !["presidencia", "juridico"].includes(u.perfil)
  )
    return new Response(null, { status: 403 });
  const es = await idsEntidades(u);
  try {
    return await transaction(async (c) => {
      const p = (
        await c.query(
          "SELECT entidade,dados FROM gov_processos WHERE id=$1 AND entidade=ANY($2::uuid[]) AND tipo='minutas' FOR SHARE",
          [id.data, es],
        )
      ).rows[0];
      if (!p) return new Response(null, { status: 404 });
      const { resumo, zip } = await gerarPacote(c, p.entidade, p.dados);
      if (resumo !== p.dados.resumo) throw Error();
      const b = zip.generate({ type: "nodebuffer" });
      await evento(
        c,
        u,
        p.entidade,
        "exportacao",
        id.data,
        "Minutas para revisão",
        { resumo, hash: sha(b) },
      );
      return new Response(new Uint8Array(b), {
        headers: {
          "Content-Type": "application/zip",
          "Cache-Control": "private, no-store",
          "Content-Disposition": "attachment; filename=minutas.zip",
        },
      });
    });
  } catch {
    return new Response(
      "Pacote indisponível. Verifique a proposta, os modelos e as versões antes de gerar novamente.",
      { status: 409 },
    );
  }
}
