import { usuarioAtual } from "@/server/auth";
import { idsEntidades } from "@/server/entidades";
import { one } from "@/server/db";
import { abrir } from "@/server/governanca/base";
import { jsPDF } from "jspdf";
export async function GET(req: Request) {
  const u = await usuarioAtual();
  if (!u || u.trocar_senha || !["comercial", "presidencia"].includes(u.perfil))
    return new Response(null, { status: 403 });
  const r = await one(
    "SELECT a.*,g.dados->>'bio' bio,g.versao FROM com_retratos a JOIN gov_processos g ON g.id=a.id WHERE g.id::text=$1 AND g.entidade=ANY($2::uuid[]) AND g.estado='aprovado' AND ($3 OR g.autor=$4)",
    [new URL(req.url).searchParams.get("id"), await idsEntidades(u),u.perfil==="presidencia",u.id],
  );
  if (!r) return new Response(null, { status: 404 });
  const pdf = new jsPDF(),
    imagem = new Uint8Array(abrir(r.imagem, r.hash)),
    f = pdf.getImageProperties(imagem),
    w = Math.min(75, (94 * f.width) / f.height);
  pdf.setFillColor("#09375e");
  pdf.rect(0, 0, 210, 118, "F");
  pdf.setTextColor("#ffffff");
  pdf.setFontSize(12);
  pdf.text("CRAC   /   IMPRENSA", 16, 22);
  pdf.setFontSize(22);
  pdf.text(pdf.splitTextToSize(r.nome, 92), 16, 46);
  pdf.setFontSize(12);
  pdf.text(r.posicao || "", 16, 94);
  pdf.addImage(
    imagem,
    r.mime === "image/png" ? "PNG" : "JPEG",
    196 - w,
    118 - (w * f.height) / f.width,
    w,
    (w * f.height) / f.width,
  );
  pdf.setTextColor("#14354c");
  pdf.text(
    r.provisoria ? "Foto provisória autorizada" : "Foto oficial",
    16,
    132,
  );
  pdf.text(pdf.splitTextToSize(r.bio, 170), 16, 152);
  pdf.setFontSize(9);
  pdf.text("Ficha aprovada · versão " + r.versao, 16, 279);
  return new Response(pdf.output("arraybuffer"), {
    headers: {
      "Content-Type": "application/pdf",
      "Cache-Control": "private, no-store",
      "Content-Disposition": "attachment; filename=imprensa.pdf",
    },
  });
}
