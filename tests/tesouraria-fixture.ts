import { randomUUID } from "node:crypto";
import { one, query, transaction } from "@/server/db";
import { baixarParcela } from "@/server/finance/titulos";
import { cifrar } from "@/server/fiscal/arquivos";
import { evento, hoje, sha } from "@/server/governanca/base";
import { solicitar, decidir, PedidoPg } from "@/server/finance/tesouraria";
import { cnpj, pessoa } from "./compra-fixture";
import { documentoValido } from "@/lib/fornecedores";
import { normalizarDocumento } from "@/lib/documentos-fiscais";
export async function autorizarTeste(
  ...[u, d]: Parameters<typeof baixarParcela>
) {
  process.env.DOCUMENTOS_CHAVE ??= "ab".repeat(32);
  const x = (await one(
    "SELECT t.*,a.documento,a.tipo_pessoa FROM fin_titulos t JOIN parceiros a ON a.id=t.parceiro_id JOIN fin_parcelas p ON p.titulo_id=t.id WHERE p.id=$1",
    [d.parcela_id],
  ))!;
  if (
    x.tipo !== "pagar" ||
    (await one("SELECT 1 FROM fin_baixas WHERE chave_envio=$1", [
      d.chave_envio,
    ]))
  )
    return d;
  const e = x.entidade_id,
    p = x.parceiro_id,
    pres = await pessoa(e, "presidencia");
  let doc = normalizarDocumento(x.documento);
  if (!documentoValido(doc, true)) {
    doc = cnpj();
    await query(
      "UPDATE parceiros SET tipo_pessoa='PJ',documento=$1 WHERE id=$2",
      [doc, p],
    );
  }
  const conta =
    d.conta_id ??
    (await one(
      "INSERT INTO contas(nome,entidade_id,ativo,verificada_em,finalidade) VALUES($1,$2,true,now(),'operacional') RETURNING id",
      [randomUUID(), e],
    ))!.id;
  async function prova(fin: string) {
    return (await one(
      "INSERT INTO gov_arquivos(entidade,autor,area,finalidade,nome,mime,hash,conteudo) VALUES($1,$2,'financeiro',$3,'teste','application/pdf',$4,'x') RETURNING id",
      [e, u.id, fin, randomUUID()],
    ))!.id;
  }
  let dest = await one(
    "SELECT id FROM fin_destinos WHERE entidade=$1 AND parceiro=$2 AND estado='validado'",
    [e, p],
  );
  if (!dest) {
    const b = Buffer.from(
      JSON.stringify({
        documento: doc,
        tipo: doc.length === 14 ? "cnpj" : "cpf",
        pix: doc,
        inicio: "2000-01-01",
        fim: "2099-01-01",
      }),
    );
    dest = await one(
      "INSERT INTO fin_destinos(entidade,parceiro,dados,hash,mascara,inicio,fim,prova,autor,revisor,estado) VALUES($1,$2,$3,$4,'teste','2000-01-01','2099-01-01',$5,$6,$7,'validado') RETURNING id",
      [
        e,
        p,
        cifrar(b, sha(b)),
        sha(b),
        await prova("titularidade"),
        u.id,
        pres.id,
      ],
    );
  }
  const forma = d.forma || "transferencia";
  await query(
    "UPDATE fin_autorizacoes SET estado='invalidada' WHERE parcela=$1 AND estado='autorizada' AND valor<>$2",
    [d.parcela_id, d.valor],
  );
  const a =
    (
      await one(
        "SELECT id FROM fin_autorizacoes WHERE parcela=$1 AND estado='autorizada'",
        [d.parcela_id],
      )
    )?.id ??
    (await transaction(async (c) => {
      const id = await solicitar(
        c,
        u,
        PedidoPg.parse({
          ...d,
          parcela: d.parcela_id,
          destino: dest!.id,
          conta,
          forma,
          justificativa: "Teste de pagamento",
        }),
      );
      await decidir(c, pres, id, true, "teste autorizado");
      return id;
    }));
  const comprovante = d.comprovante || (await prova("pagamento"));
  await transaction((c) =>
    evento(c, u, e, "pagamento", a, "comprovante", { id: comprovante }),
  );
  return {
    ...d,
    forma,
    conta_id: conta,
    autorizacao: a,
    comprovante,
    favorecido: d.favorecido || doc,
    data_baixa: d.data_baixa > hoje() ? hoje() : d.data_baixa,
  };
}
export async function pagarTeste(...args: Parameters<typeof baixarParcela>) {
  return baixarParcela(args[0], await autorizarTeste(...args));
}
