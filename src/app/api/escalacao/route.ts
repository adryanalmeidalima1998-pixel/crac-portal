import { usuarioAtual } from "@/server/auth";
import { idsEntidades } from "@/server/entidades";
import { transaction } from "@/server/db";
import { agenda } from "@/server/governanca/jogo";
import { evento, sha } from "@/server/governanca/base";
import { jsPDF } from "jspdf";
import { data } from "@/lib/format";
export async function GET(req: Request) {
  const u = await usuarioAtual();
  if (
    !u ||
    u.trocar_senha ||
    !["executivo", "presidencia", "comissao"].includes(u.perfil)
  )
    return new Response(null, { status: 403 });
  const es = await idsEntidades(u);
  return transaction(async (c) => {
    const r = (
      await c.query(
        "SELECT * FROM gov_processos WHERE id::text=$1 AND tipo='delegacao' AND entidade=ANY($2::uuid[]) AND estado='aprovada' FOR SHARE",
        [new URL(req.url).searchParams.get("id"), es],
      )
    ).rows[0];
    if (!r) return new Response(null, { status: 404 });
    const j = await agenda(c, r.dados.jogo, r.entidade);
    if (sha(JSON.stringify(j)) !== r.dados.versaoAgenda)
      return new Response("Agenda alterada. Reabra e revalide.", {
        status: 409,
      });
    const pdf = new jsPDF();
    pdf.setFontSize(10);
    pdf.text(
      "CRAC   /   USO INTERNO   /   MODELO NÃO HOMOLOGADO   /   V" + r.versao,
      17,
      17,
    );
    pdf.setFontSize(17);
    pdf.text("Convocação e escalação", 17, 31);
    pdf.setFontSize(11);
    pdf.text(
      [j.adversario, data(j.dia), j.hora, j.local]
        .filter(Boolean)
        .join("  ·  ")
        .slice(0, 83),
      17,
      42,
    );
    let y = 56;
    for (const papel of ["titular", "reserva"])
      for (const a of JSON.parse(r.dados.relacao)) {
        if (a.papel !== papel) continue;
        if (y > 270) {
          pdf.addPage();
          pdf.text("Uso interno · versão " + r.versao, 17, 17);
          y = 30;
        }
        pdf.text(String(a.camisa), 18, y);
        pdf.text(a.nome.slice(0, 47), 34, y);
        pdf.text(papel, 158, y);
        y += 8;
      }
    await evento(c, u, r.entidade, "exportacao", r.id, "PDF interno", {
      versao: r.versao,
    });
    return new Response(pdf.output("arraybuffer"), {
      headers: {
        "Content-Type": "application/pdf",
        "Cache-Control": "private, no-store",
        "Content-Disposition": "attachment; filename=escalacao.pdf",
      },
    });
  }).catch(() => new Response("Confira a agenda.", { status: 409 }));
}
