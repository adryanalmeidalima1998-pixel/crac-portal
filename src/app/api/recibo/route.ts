import { jsPDF } from "jspdf";
import { usuarioAtual } from "@/server/auth";
import { idsEntidades } from "@/server/entidades";
import { transaction } from "@/server/db";
import { extenso, moedaBR, dataBR } from "@/lib/juridico/contratos";
import { z } from "zod";
export async function GET(req: Request) {
  const u = await usuarioAtual(),
    id = new URL(req.url).searchParams.get("baixa");
  if (
    !u ||
    u.trocar_senha ||
    !["presidencia", "financeiro"].includes(u.perfil) ||
    !z.uuid().safeParse(id).success
  )
    return new Response(null, { status: 403 });
  const es = await idsEntidades(u);
  const r = await transaction(async (c) => {
    const x = (
      await c.query(
        `SELECT b.data_baixa::text dia,b.forma,b.valor+b.juros+b.multa-b.desconto recebido,m.nome,m.funcao,m.desconto,m.antecipacao,f.competencia::text mes,f.id,e.nome entidade,a.prova,g.dados FROM fin_baixas b JOIN fin_autorizacoes a ON a.baixa=b.id JOIN fin_parcelas p ON p.id=b.parcela_id JOIN rh_fechamentos f ON f.titulo=p.titulo_id JOIN gov_processos g ON g.id=f.id JOIN folha_itens m ON m.id=f.item JOIN entidades e ON e.id=f.entidade WHERE b.id=$1 AND b.estornada_em IS NULL AND a.prova IS NOT NULL AND f.entidade=ANY($2::uuid[]) FOR SHARE OF b`,
        [id, es],
      )
    ).rows[0];
    if (!x) return null;
    await c.query(
      "INSERT INTO rh_recibos(baixa,fechamento,autor) VALUES($1,$2,$3) ON CONFLICT DO NOTHING",
      [id, x.id, u.id],
    );
    return {
      ...x,
      numero: (
        await c.query("SELECT numero FROM rh_recibos WHERE baixa=$1", [id])
      ).rows[0].numero,
    };
  });
  if (!r) return new Response(null, { status: 404 });
  const pdf = new jsPDF();
  pdf.setFontSize(15);
  pdf.text("Recibo de pagamento nº " + r.numero, 20, 25);
  pdf.setFontSize(11);
  pdf.text(
    pdf.splitTextToSize(
      [
        r.entidade,
        r.nome + " · " + r.funcao,
        "Competência " + dataBR(r.mes),
        "Valor desta baixa " +
          moedaBR(+r.recebido) +
          " (" +
          extenso(+r.recebido) +
          ")",
        dataBR(r.dia) + " · " + r.forma,
        "Comprovante " + r.prova,
        "Demonstrativo da competência",
        "Bruto " +
          moedaBR(+r.dados.bruto) +
          " · descontos " +
          moedaBR(+r.desconto) +
          " · adiantamento " +
          moedaBR(+r.antecipacao) +
          " · retenções " +
          moedaBR(+r.dados.retencoes),
        ...[
          "salario",
          "imagem",
          "moradia",
          "alimentacao",
          "viagem",
          "premio",
          "outros",
        ].map((k) => k + "  " + moedaBR(+r.dados[k])),
        "Confirmação restrita ao valor desta baixa.",
        "",
        "________________________________",
        "Assinatura do beneficiário",
      ].join("\n\n"),
      164,
    ),
    20,
    39,
  );
  return new Response(pdf.output("arraybuffer"), {
    headers: {
      "Content-Type": "application/pdf",
      "Cache-Control": "private, no-store",
      "Content-Disposition": "attachment; filename=recibo-" + r.numero + ".pdf",
    },
  });
}
