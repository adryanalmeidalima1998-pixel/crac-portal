import { usuarioAtual } from "@/server/auth";
import { idsEntidades } from "@/server/entidades";
import { one, query } from "@/server/db";
import { jsPDF } from "jspdf";
import PizZip from "pizzip";
import { abrir, sha } from "@/server/governanca/base";
import { z } from "zod";
export async function GET(req: Request) {
  const u = await usuarioAtual(),
    p = new URL(req.url).searchParams,
    id = p.get("id"),
    publico = p.has("publico");
  if (
    !u ||
    u.trocar_senha ||
    !["admin", "financeiro", "juridico", "presidencia"].includes(u.perfil) ||
    !z.uuid().safeParse(id).success
  )
    return new Response(null, { status: 403 });
  const r = await one(
    "SELECT * FROM gov_processos WHERE id=$1 AND entidade=ANY($2::uuid[]) AND tipo='prestacao'",
    [id, await idsEntidades(u)],
  );
  if (!r) return new Response(null, { status: 404 });
  const pdf = new jsPDF(),
    zip = new PizZip();
  if (!r.dados.indice || sha(r.dados.indice) !== r.dados.hash)
    return new Response("Índice divergente. Solicite nova conferência.", {
      status: 409,
    });
  const itens = JSON.parse(r.dados.indice),
    linhas = [
      "data;movimento;valor;rubrica;lancamento;extrato;baixa;titulo;autorizacao;prova;origem",
    ];
  pdf.setFontSize(14);
  pdf.text("CRAC | Prestação de contas · versão " + r.versao, 15, 20);
  pdf.setFontSize(10);
  pdf.text(
    publico
      ? "Prévia agregada para revisão jurídica antes de publicar"
      : "Índice interno · " + id,
    15,
    29,
  );
  const totais = new Map<string, bigint>();
  for (const i of itens) {
    const [inteiro, fracao = ""] = String(i.valor).split(".");
    const valor = BigInt(inteiro) * BigInt(100) + BigInt(fracao.padEnd(2, "0"));
    totais.set(i.tipo, (totais.get(i.tipo) ?? BigInt(0)) + valor);
  }
  if(r.dados.de&&r.dados.ate)pdf.text("Período "+r.dados.de+" a "+r.dados.ate,15,37);
  let y = 46,
    saldo = BigInt(0);
  const moeda = (c: bigint) => {
    const n = c < BigInt(0) ? -c : c;
    return (
      (c < BigInt(0) ? "-" : "") +
      "R$ " +
      String(n / BigInt(100)) +
      "," +
      String(n % BigInt(100)).padStart(2, "0")
    );
  };
  const rotulos: Record<string, string> = {
    liberacao: "Liberação",
    rendimento: "Rendimento",
    despesa: "Despesa",
    restituicao: "Restituição",
  };
  for (const [nome, v] of totais) {
    saldo += nome === "liberacao" || nome === "rendimento" ? v : -v;
    pdf.text((rotulos[nome] || nome) + "    " + moeda(v), 15, y);
    y += 6;
  }
  pdf.text(
    totais.size
      ? "Saldo dos movimentos    " + moeda(saldo)
      : "Sem movimentos nesta versão.",
    15,
    y,
  );
  y += 11;
  if (!publico)
    for (const i of itens) {
      if (y > 275) {
        pdf.addPage();
        y = 20;
      }
      pdf.text(
        [i.dia, i.tipo, "R$ " + i.valor, i.lancamento_id].join("    "),
        15,
        y,
      );
      y += 7;
      linhas.push(
        [
          i.dia,
          i.tipo,
          i.valor,
          i.rubrica,
          i.lancamento_id,
          i.extrato,
          i.baixa,
          i.titulo,
          i.autorizacao,
          i.prova,
          i.origem_id,
        ]
          .map((v) => String(v ?? "").replace(/[^a-z0-9.#_-]/gi, ""))
          .join(";"),
      );
    }
  const b = pdf.output("arraybuffer");
  if (!publico) {
    zip.file("demonstrativo.pdf", b);
    zip.file("indice.csv", "\ufeff" + linhas.join("\r\n"));
    const hist = await query(
      "SELECT autor,criado,dados,acao FROM gov_eventos WHERE alvo=$1 AND area='prestacao' AND (dados->>'versao')::int<=$2 ORDER BY id",
      [id, r.versao],
    );
    zip.file("historico.json", JSON.stringify(hist));
    const ids = hist
      .flatMap((h) => ["termo", "metas", "ato"].map((k) => h.dados.d?.[k]))
      .filter(Boolean);
    for (const a of await query(
      "SELECT * FROM gov_arquivos WHERE id=ANY($1::uuid[]) AND entidade=$2",
      [ids, r.entidade],
    ))
      zip.file(
        "anexos/" + a.id + "." + a.mime.split("/")[1],
        abrir(a.conteudo, a.hash),
      );
  }
  await query(
    "INSERT INTO gov_eventos(entidade,area,alvo,acao,autor,dados) VALUES($1,'exportacao',$2,$3,$4,'{}')",
    [r.entidade, id, publico ? "prévia" : "dossiê", u.id],
  );
  return new Response(
    publico ? b : new Uint8Array(zip.generate({ type: "uint8array" })),
    {
      headers: {
        "Cache-Control": "private, no-store",
        "Content-Type": publico ? "application/pdf" : "application/zip",
        "Content-Disposition":
          "attachment; filename=" + (publico ? "previa.pdf" : "prestacao.zip"),
      },
    },
  );
}
