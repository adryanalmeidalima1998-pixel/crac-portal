import { usuarioAtual } from "@/server/auth";
import { idsEntidades } from "@/server/entidades";
import { transaction } from "@/server/db";
import { abrir, evento } from "@/server/governanca/base";
import { data, moeda } from "@/lib/format";
import PizZip from "pizzip";
import { jsPDF } from "jspdf";
import { z } from "zod";
export async function GET(req: Request) {
  const u = await usuarioAtual(),
    id = new URL(req.url).searchParams.get("id");
  const negar = () => new Response(null, { status: 403 });
  if (!u || u.trocar_senha || !z.uuid().safeParse(id).success) return negar();
  const es = await idsEntidades(u);
  return transaction(async (c) => {
    const r = (
      await c.query(
        "SELECT g.*,e.nome entidade_nome FROM gov_processos g JOIN entidades e ON e.id=g.entidade WHERE g.id=$1 AND g.entidade=ANY($2::uuid[]) AND g.tipo IN ('reembolso','pacote') FOR SHARE OF g",
        [id, es],
      )
    ).rows[0];
    if (
      !r ||
      !(
        r.tipo === "pacote"
          ? ["comercial", "presidencia", "financeiro"]
          : ["financeiro", "presidencia"]
      ).includes(u.perfil)
    )
      return negar();
    const d = r.dados,
      pdf = new jsPDF(),
      com = r.tipo === "pacote";
    pdf.setFillColor("#0a2947");
    pdf.rect(0, 0, 210, 42, "F");
    pdf.setTextColor("#ffffff");
    pdf.setFontSize(10);
    pdf.text("CRAC    /    " + r.entidade_nome.slice(0, 64), 15, 13);
    pdf.setFontSize(18);
    pdf.text(com ? "Proposta de parceria" : "Dossiê de reembolso", 15, 29);
    pdf.setFontSize(10);
    pdf.setTextColor("#0a2947");
    let y = 54;
    const linha = (texto: string, forte = false) => {
      pdf.setFont("helvetica", forte ? "bold" : "normal");
      pdf.setFontSize(forte ? 12 : 10);
      for (const l of pdf.splitTextToSize(texto, 174)) {
        if (y >= 276) {
          pdf.addPage();
          y = 20;
        }
        pdf.text(l, 16, y);
        y += 6;
      }
      y += 3;
    };
    const headers = {
      "Cache-Control": "private, no-store",
      "Content-Type": com ? "application/pdf" : "application/zip",
      "Content-Disposition":
        "attachment; filename=" + (com ? "proposta.pdf" : "reembolso.zip"),
    };
    if (com) {
      linha(d.objeto, true);
      linha(
        "Válida até " +
          data(d.validade) +
          "   /   v" +
          r.versao +
          "   /   Sujeita à disponibilidade e assinatura de contrato.",
      );
      for (const n of [1, 2, 3, 4, 5])
        if (d["opcao" + n]) {
          linha("Opção " + n + "     " + moeda(+d["preco" + n]), true);
          linha(d["opcao" + n]);
        }
      linha("Contato institucional", true);
      linha(d.contato);
      await evento(c, u, r.entidade, "exportacao", r.id, "Proposta em PDF", {
        versao: r.versao,
      });
      return new Response(pdf.output("arraybuffer"), { headers });
    }
    const logs = (
      await c.query(
        "SELECT a.criado,a.acao,a.dados->'d'->>'parecer' parecer,p.nome FROM gov_eventos a JOIN usuarios p ON p.id=a.autor WHERE a.alvo=$1 AND a.area='reembolso' ORDER BY a.id",
        [id],
      )
    ).rows;
    const baixas = (
      await c.query(
        "SELECT b.id,b.data_baixa::text dia,b.valor,b.forma,a.prova,b.estornada_em,x.id extrato FROM fin_baixas b JOIN fin_autorizacoes a ON a.baixa=b.id JOIN fin_parcelas p ON p.id=b.parcela_id LEFT JOIN fin_extrato_linhas x ON x.lancamento_id=b.lancamento_id AND x.situacao='conciliado' WHERE p.titulo_id=$1",
        [d.titulo || null],
      )
    ).rows;
    linha("Acesso restrito · " + r.estado + " · versão " + r.versao, true);
    linha("Protocolo " + id);
    linha(d.pessoa + " · " + data(d.data) + " · " + d.local);
    linha(d.objeto, true);
    linha(d.finalidade);
    linha(d.urgencia);
    if (d.atraso) linha("Atraso · " + d.atraso);
    linha(
      "Solicitado " +
        moeda(+d.valor) +
        "   /   Limite " +
        (d.limite ? moeda(+d.limite) : "pendente"),
    );
    linha("Nota " + d.numero + " · " + d.documento);
    linha("Fonte " + d.fonte + " · Rubrica " + d.rubrica);
    linha("Decisões", true);
    for (const x of logs)
      linha(
        [x.criado.toISOString(), x.nome, x.acao, x.parecer]
          .filter(Boolean)
          .join(" · "),
      );
    linha("Liquidação", true);
    if (!baixas.length) linha("Sem baixa registrada.");
    for (const b of baixas)
      linha(
        [
          data(b.dia),
          b.forma,
          moeda(+b.valor),
          b.estornada_em
            ? "Estornada"
            : b.extrato
              ? "Conciliada"
              : "Conciliação pendente",
          b.id,
        ].join(" · "),
      );
    const arquivos = [
      d.nota,
      d.relatorio,
      d.prova,
      d.prestacao,
      ...baixas.map((b) => b.prova),
    ].filter(Boolean);
    const anexos = (
      await c.query(
        "SELECT * FROM gov_arquivos WHERE entidade=$1 AND id=ANY($2::uuid[])",
        [r.entidade, arquivos],
      )
    ).rows;
    if (anexos.length !== arquivos.length)
      return new Response("Anexo indisponível. Confira o cofre.", {
        status: 409,
      });
    const zip = new PizZip();
    linha("Índice de evidências", true);
    for (const a of anexos) {
      const nome = a.id + "." + a.mime.split("/")[1];
      linha(a.finalidade + " · " + nome);
      linha("SHA-256 " + a.hash);
      zip.file(nome, abrir(a.conteudo, a.hash));
    }
    zip.file("indice.pdf", pdf.output("arraybuffer"));
    await evento(c, u, r.entidade, "exportacao", r.id, "Dossiê de reembolso", {
      versao: r.versao,
    });
    return new Response(new Uint8Array(zip.generate({ type: "uint8array" })), {
      headers,
    });
  });
}
