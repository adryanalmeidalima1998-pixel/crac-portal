import "server-only";
import type { PoolClient } from "pg";
import { normalizarDocumento as norm } from "@/lib/documentos-fiscais";
import { hojeBR } from "@/lib/periodo";
export async function liberar(
  c: PoolClient,
  id: string,
  d: {
    forma: string | null;
    conta_id: string | null;
    comprovante?: string;
    favorecido?: string;
    data_baixa: string;
    juros: number;
    multa: number;
    desconto: number;
  },
) {
  const t = (
    await c.query(
      `SELECT t.origem_tipo,t.parceiro_id,a.documento,split_part(t.origem_id,'#',1) doc FROM fin_titulos t JOIN parceiros a ON a.id=t.parceiro_id WHERE t.id=$1`,
      [id],
    )
  ).rows[0];
  if (
    t.origem_tipo === "pedido_compra" &&
    (
      await c.query(
        "SELECT 1 FROM cmp_pedidos WHERE id::text=$1 AND regra IS NOT NULL",
        [t.doc],
      )
    ).rowCount
  )
    return "Conferência obrigatória antes de pagar este pedido.";
  if (t.origem_tipo !== "documento_fiscal") return;
  const f = (
    await c.query(
      `SELECT f.*,a.documento,e.cnpj,r.titulo_id guia FROM fin_documentos_fiscais f JOIN parceiros a ON a.id=f.fornecedor_id JOIN entidades e ON e.id=f.entidade_id LEFT JOIN fin_retencoes r ON r.documento_id=f.id AND r.titulo_id=$2 WHERE f.id::text=$1 FOR UPDATE OF f`,
      [t.doc, id],
    )
  ).rows[0];
  if (f?.estado === "legado" && f.titulo_id === id) return;
  if (
    !f ||
    !["conferido", "fechado"].includes(f.estado) ||
    (!f.guia && f.titulo_id !== id)
  )
    return "Pagamento bloqueado até a conferência fiscal.";
  if (
    !d.conta_id ||
    (!f.guia && !["pix", "transferencia"].includes(d.forma ?? "")) ||
    d.juros ||
    d.multa ||
    d.desconto
  )
    return "Confira a conta, o valor exato e a forma de pagamento. Fornecedor exige PIX ou transferência.";
  if (
    !d.comprovante ||
    !(
      await c.query(
        "SELECT 1 FROM fin_dossie a WHERE a.id=$1 AND documento_id=$2 AND finalidade='comprovante' AND NOT EXISTS(SELECT 1 FROM fin_provas WHERE arquivo=a.id) FOR UPDATE",
        [d.comprovante, t.doc],
      )
    ).rowCount
  )
    return "Anexe um comprovante exclusivo na Central fiscal e informe o código.";
  if (
    !norm(t.documento) ||
    norm(d.favorecido) !== norm(t.documento) ||
    norm(f.documento) !== norm(f.revisao.emitente) ||
    norm(f.cnpj) !== norm(f.revisao.tomador)
  )
    return "CNPJ do favorecido ou da nota divergente.";
  const limite = [hojeBR().iso, d.data_baixa].sort()[1];
  const p = (
    await c.query(
      `SELECT id,banco_em,documento,estado,validade::text ate FROM forn_protocolos WHERE entidade_id=$1 AND parceiro_id=$2 ORDER BY atualizado_em DESC LIMIT 1 FOR UPDATE`,
      [f.entidade_id, f.fornecedor_id],
    )
  ).rows[0];
  if (
    !p ||
    p.estado !== "habilitado" ||
    !p.ate ||
    p.ate < limite ||
    !p.banco_em ||
    norm(p.documento) !== norm(f.documento)
  )
    return "Revalide a habilitação e a titularidade bancária do emissor.";
  const xs = (
    await c.query(
      "SELECT DISTINCT ON(item) item,resultado,validade::text ate,arquivo_id FROM forn_conferencias WHERE protocolo_id=$1 ORDER BY item,id DESC",
      [p.id],
    )
  ).rows;
  const ok = (k: string) =>
    xs.some(
      (x) =>
        x.item === k &&
        x.arquivo_id &&
        x.ate >= limite &&
        (k === "receita"
          ? x.resultado === "ativo"
          : x.resultado === "regular" ||
            (k !== "declaracao" && x.resultado === "cpend")),
    );
  if (
    !ok("receita") ||
    (!ok("declaracao") &&
      !["federal", "estadual", "municipal", "fgts", "trabalhista"].every(ok))
  )
    return "Exige CNPJ ativo e declaração assinada ou certidões vigentes no protocolo.";
}
