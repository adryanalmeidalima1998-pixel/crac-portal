import "server-only";
import { z } from "zod";
import { normalizarDocumento as doc } from "@/lib/documentos-fiscais";
import { documentoValido } from "@/lib/fornecedores";
import { cifrar } from "../fiscal/arquivos";
import {
  acesso,
  abrir,
  arquivo,
  cent,
  evento,
  exigir,
  hoje,
  reforcar,
  sha,
  type C,
  type U,
} from "../governanca/base";
import { prepararBaixaFonte, rateiosTitulo } from "./fontes";
import { one, transaction } from "../db";
import { idsEntidades } from "../entidades";
import { verificarPagamento } from "../fornecedores/regras";
const dinheiro = z.coerce.number().min(0).max(999999999).multipleOf(0.01);
const campo = z.string().trim().min(1).max(150);
const tipos = ["admin", "financeiro"];
export const Banco = z.object({
  entidade: z.uuid(),
  parceiro: z.uuid(),
  banco: campo,
  agencia: campo,
  conta: campo,
  titular: campo,
  documento: campo.transform(doc),
  tipo: z.enum(["cpf", "cnpj", "telefone", "email", "aleatoria", "sem_pix"]),
  pix: z.string().trim().max(150),
  inicio: z.iso.date(),
  fim: z.iso.date(),
});
export function corresponde(
  d: z.infer<typeof Banco>,
  p: { documento: string; tipo_pessoa: string },
) {
  const pf = p.tipo_pessoa === "PF";
  return (
    d.documento === doc(p.documento) &&
    documentoValido(d.documento, pf) &&
    d.documento.length === (pf ? 11 : 14) &&
    d.inicio <= d.fim &&
    (d.tipo === "sem_pix"
      ? !d.pix
      : d.tipo === "cpf" || d.tipo === "cnpj"
        ? d.tipo === (pf ? "cpf" : "cnpj") && doc(d.pix) === d.documento
        : d.tipo === "email"
          ? z.email().safeParse(d.pix).success
          : d.tipo === "telefone"
            ? /^\+\d{10,15}$/.test(d.pix)
            : z.uuid().safeParse(d.pix).success)
  );
}
export async function cadastrar(
  u: U,
  d: z.infer<typeof Banco>,
  prova: File,
  senha: string,
  otp: string,
) {
  await acesso(u, d.entidade, tipos);
  await reforcar(u, senha, otp);
  return transaction(async (c) => {
    const p = (
      await c.query(
        "SELECT documento,tipo_pessoa FROM parceiros WHERE id=$1 AND ativo FOR UPDATE",
        [d.parceiro],
      )
    ).rows[0];
    exigir(
      p && corresponde(d, p) && d.fim >= hoje(),
      "Titularidade ou chave divergente. Confira o documento e o tipo de pessoa.",
    );
    const arq = await arquivo(
      c,
      u,
      d.entidade,
      "financeiro,admin,presidencia",
      "titularidade",
      prova,
    );
    const ant = (
      await c.query(
        "UPDATE fin_destinos SET estado='substituido' WHERE entidade=$1 AND parceiro=$2 AND estado<>'substituido' RETURNING id",
        [d.entidade, d.parceiro],
      )
    ).rows[0];
    if (ant)
      await c.query(
        "UPDATE fin_autorizacoes SET estado='invalidada' WHERE destino=$1 AND estado IN ('pendente','autorizada')",
        [ant.id],
      );
    const b = Buffer.from(JSON.stringify(d)),
      hash = sha(b);
    const id = (
      await c.query(
        "INSERT INTO fin_destinos(entidade,parceiro,dados,hash,mascara,inicio,fim,prova,autor) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id",
        [
          d.entidade,
          d.parceiro,
          cifrar(b, hash),
          hash,
          d.banco + " · final " + d.conta.slice(-3) + " · " + d.tipo,
          d.inicio,
          d.fim,
          arq,
          u.id,
        ],
      )
    ).rows[0].id;
    await evento(
      c,
      u,
      d.entidade,
      "banco",
      id,
      ant ? "troca bloqueada até revisão" : "cadastro",
      { anterior: ant?.id, hash, arq },
    );
    return id;
  });
}
export async function revisarBanco(
  u: U,
  id: string,
  aprovar: boolean,
  canal: string,
  referencia: string,
  senha: string,
  otp: string,
) {
  await reforcar(u, senha, otp);
  await transaction(async (c) => {
    const d = (
      await c.query(
        "SELECT b.*,p.tipo_pessoa,p.documento FROM fin_destinos b JOIN parceiros p ON p.id=b.parceiro WHERE b.id=$1 AND b.estado='pendente' FOR UPDATE OF b",
        [id],
      )
    ).rows[0];
    exigir(d && u.id !== d.autor, "Exige revisor independente.");
    await acesso(u, d.entidade, ["admin", "presidencia", "financeiro"]);
    exigir(
      ["banco", "psp", "documento"].includes(canal) &&
        referencia.trim().length >= 8,
      "Indique o canal e a prova verificada.",
    );
    if (aprovar)
      exigir(
        corresponde(JSON.parse(abrir(d.dados, d.hash).toString()), d),
        "O cadastro mudou. Reinicie a validação.",
      );
    await c.query(
      "UPDATE fin_destinos SET estado=$2,canal=$3,referencia=$4,revisor=$5,decidido=now() WHERE id=$1",
      [id, aprovar ? "validado" : "divergente", canal, referencia, u.id],
    );
    await evento(
      c,
      u,
      d.entidade,
      "banco",
      id,
      aprovar ? "validado" : "divergente",
      { canal, referencia },
    );
    if (!aprovar) {
      const pedidos = await c.query(
        "SELECT numero FROM cmp_pedidos WHERE entidade_id=$1 AND fornecedor_id=$2 AND status IN ('aprovado','enviado')",
        [d.entidade, d.parceiro],
      );
      for (const r of pedidos.rows.length
        ? pedidos.rows
        : [{ numero: "BAN-" + id.slice(0, 8) }])
        await corrigir(c, u, d.entidade, d.parceiro, r.numero);
    }
  });
}
export async function corrigir(
  c: C,
  u: U,
  e: string,
  par: string,
  protocolo: string,
) {
  await acesso(u, e, ["financeiro", "admin", "presidencia"]);
  const texto =
    "Protocolo " +
    protocolo +
    ". Precisamos confirmar a titularidade antes de prosseguir. Por favor, atualize banco, agência, conta, titular e tipo de chave e anexe comprovante oficial pelo canal seguro do clube. Não envie dados bancários por mensagem.";
  const id = (
    await c.query(
      "INSERT INTO fin_correcoes(entidade,parceiro,protocolo,texto,autor) VALUES($1,$2,$3,$4,$5) RETURNING id",
      [e, par, protocolo, texto, u.id],
    )
  ).rows[0].id;
  await evento(c, u, e, "banco", id, "rascunho", { protocolo });
}
export const PedidoPg = z.object({
  parcela: z.uuid(),
  conta: z.uuid(),
  destino: z.uuid(),
  valor: dinheiro.positive(),
  juros: dinheiro.default(0),
  multa: dinheiro.default(0),
  desconto: dinheiro.default(0),
  forma: z.enum(["pix", "transferencia", "boleto"]),
  justificativa: z.string().trim().min(6).max(600),
});
export async function destinoAtual(c: C, e: string, p: string, dia = hoje()) {
  const r = (
    await c.query(
      `SELECT d.*,a.documento,a.tipo_pessoa FROM fin_destinos d JOIN parceiros a ON a.id=d.parceiro AND a.ativo WHERE d.entidade=$1 AND d.parceiro=$2 AND d.estado='validado' AND $3::date BETWEEN inicio AND fim AND $4::date BETWEEN inicio AND fim FOR SHARE OF d,a`,
      [e, p, dia, hoje()],
    )
  ).rows[0];
  exigir(
    r && corresponde(JSON.parse(abrir(r.dados, r.hash).toString()), r),
    "Titularidade desconhecida, divergente ou vencida. Solicite revisão.",
  );
  return r;
}
async function conferir(c: C, u: U, d: z.infer<typeof PedidoPg>, dia: string) {
  const x = (
    await c.query(
      `SELECT t.*,p.valor,p.vencimento,(p.valor-coalesce((SELECT sum(valor) FROM fin_baixas WHERE parcela_id=p.id AND estornada_em IS NULL),0)) saldo FROM fin_parcelas p JOIN fin_titulos t ON t.id=p.titulo_id WHERE p.id=$1 AND t.cancelado_em IS NULL AND t.tipo='pagar' FOR UPDATE OF p,t`,
      [d.parcela],
    )
  ).rows[0];
  exigir(x, "Parcela indisponível.");
  await acesso(u, x.entidade_id, ["financeiro", "admin", "presidencia"]);
  exigir(
    cent(d.valor) <= cent(x.saldo) &&
      cent(d.valor) + cent(d.juros) + cent(d.multa) > cent(d.desconto),
    "Valor incompatível com o saldo.",
  );
  const banco = await destinoAtual(c, x.entidade_id, x.parceiro_id, dia);
  if (x.origem_tipo === "folha")
    exigir(
      ["pix", "transferencia"].includes(d.forma) &&
        (await c.query("SELECT 1 FROM rh_fechamentos WHERE titulo=$1", [x.id]))
          .rowCount,
      "Folha exige fechamento e Pix ou TED próprios.",
    );
  if (x.origem_tipo === "reembolso")
    exigir(
      ["pix", "transferencia"].includes(d.forma) &&
        banco.tipo_pessoa === "PF" &&
        (
          await c.query(
            "SELECT 1 FROM fin_reembolsos r JOIN fin_documentos_fiscais d ON d.id=r.documento WHERE r.titulo=$1 AND r.beneficiario=$2 AND d.estado IN ('conferido','fechado')",
            [x.id, x.parceiro_id],
          )
        ).rowCount,
      "Reembolso apenas à conta própria do solicitante por Pix ou TED.",
    );
  exigir(d.destino === banco.id, "A conta mudou. Solicite nova autorização.");
  const dados = JSON.parse(abrir(banco.dados, banco.hash).toString());
  exigir(d.forma !== "pix" || dados.tipo !== "sem_pix", "Pix não verificado.");
  const conta = (
    await c.query(
      "SELECT id,entidade_id,codigo_banco,agencia,numero_conta,conta_digito,verificada_em,finalidade FROM contas WHERE id=$1 AND ativo AND entidade_id=$2 AND verificada_em IS NOT NULL FOR SHARE",
      [d.conta, x.entidade_id],
    )
  ).rows[0];
  exigir(conta, "Conta pagadora incompatível com a entidade.");
  const rs = await rateiosTitulo(c, x.id);
  exigir(
    rs.length
      ? rs.some((r) => r.conta_id === d.conta && r.status === "ativa")
      : conta.finalidade !== "fomento",
    "Conta incompatível com a fonte.",
  );
  await prepararBaixaFonte(
    c,
    x.id,
    d.conta,
    dia,
    d.valor,
    !!(d.juros || d.multa || d.desconto),
  );
  if (x.origem_tipo === "documento_fiscal") {
    const f = (
      await c.query(
        `SELECT d.*,r.titulo_id guia FROM fin_documentos_fiscais d LEFT JOIN fin_retencoes r ON r.documento_id=d.id AND r.titulo_id=$2 WHERE d.id::text=$1`,
        [x.origem_id.split("#")[0], x.id],
      )
    ).rows[0];
    exigir(
      f &&
        (f.guia || f.estado === "legado" || d.forma !== "boleto") &&
        ["conferido", "fechado", "legado"].includes(f.estado) &&
        (f.guia ||
          (f.fornecedor_id === x.parceiro_id &&
            doc(f.revisao?.emitente ?? banco.documento) ===
              doc(banco.documento))),
      "Titular e emissor divergentes ou nota pendente.",
    );
  }
  if (
    (
      await c.query("SELECT 1 FROM fin_agencias WHERE parceiro=$1", [
        x.parceiro_id,
      ])
    ).rowCount
  ) {
    exigir(
      x.origem_tipo === "documento_fiscal" &&
        (
          await c.query(
            `SELECT 1 FROM fin_documentos_fiscais d JOIN jur_contratos k ON k.numero=d.revisao->>'contrato' AND k.entidade_id=d.entidade_id JOIN jur_partes j ON j.contrato_id=k.id AND j.parceiro_id=d.fornecedor_id WHERE d.titulo_id=$1 AND d.estado IN('conferido','fechado') AND k.status IN('assinado','vigente')`,
            [x.id],
          )
        ).rowCount,
      "Agência exige obrigação fiscal e contrato próprios aprovados.",
    );
  }
  await verificarPagamento(
    c,
    x.id,
    dia,
    rs.map((r) => r.fonte_id),
  );
  return {
    e: x.entidade_id,
    doc: doc(banco.documento),
    fiscal: x.origem_tipo === "documento_fiscal",
    titulo: x.id,
    assinatura: sha(
      JSON.stringify([x, conta, banco.hash, rs.map((r) => r.id)]),
    ),
  };
}
export async function solicitar(c: C, u: U, d: z.infer<typeof PedidoPg>) {
  exigir(tipos.includes(u.perfil), "Solicitação reservada ao Financeiro.");
  const x = await conferir(c, u, d, hoje());
  const a = (
    await c.query(
      `INSERT INTO fin_autorizacoes(parcela,destino,conta,valor,juros,multa,desconto,forma,justificativa,pedido_por,assinatura) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
      [
        d.parcela,
        d.destino,
        d.conta,
        d.valor,
        d.juros,
        d.multa,
        d.desconto,
        d.forma,
        d.justificativa,
        u.id,
        x.assinatura,
      ],
    )
  ).rows[0];
  await evento(c, u, x.e, "pagamento", a.id, "solicitado", d);
  return a.id as string;
}
export async function decidir(
  c: C,
  u: U,
  id: string,
  sim: boolean,
  motivo: string,
) {
  const a = (
    await c.query(
      "SELECT a.*,d.entidade FROM fin_autorizacoes a JOIN fin_destinos d ON d.id=a.destino WHERE a.id=$1 AND a.estado IN ('pendente','autorizada') FOR UPDATE OF a",
      [id],
    )
  ).rows[0];
  exigir(
    a && a.pedido_por !== u.id && motivo.trim().length >= 5,
    "Exige decisão independente e motivada.",
  );
  await acesso(u, a.entidade, ["presidencia"]);
  if (sim)
    exigir(
      a.estado === "pendente" &&
        (await conferir(c, u, PedidoPg.parse(a), hoje())).assinatura ===
          a.assinatura,
      "Dados alterados. Recuse e reabra a solicitação.",
    );
  await c.query(
    "UPDATE fin_autorizacoes SET estado=$2,decisor=$3,decisao_em=now() WHERE id=$1",
    [id, sim ? "autorizada" : "negada", u.id],
  );
  await evento(
    c,
    u,
    a.entidade,
    "pagamento",
    id,
    sim ? "autorizada" : "negada",
    { motivo },
  );
}
export async function executarPagamento(
  c: C,
  u: U,
  d: {
    autorizacao?: string;
    parcela_id: string;
    conta_id: string | null;
    valor: number;
    juros: number;
    multa: number;
    desconto: number;
    forma: string | null;
    data_baixa: string;
    comprovante?: string;
    favorecido?: string;
  },
) {
  exigir(
    d.autorizacao && tipos.includes(u.perfil),
    "É necessária autorização da Presidência e execução pelo Financeiro.",
  );
  const a = (
    await c.query(
      "SELECT * FROM fin_autorizacoes WHERE id=$1 AND estado='autorizada' FOR UPDATE",
      [d.autorizacao],
    )
  ).rows[0];
  exigir(
    a &&
      a.decisor !== u.id &&
      a.parcela === d.parcela_id &&
      a.conta === d.conta_id &&
      a.forma === d.forma &&
      (["valor", "juros", "multa", "desconto"] as const).every(
        (k) => cent(a[k]) === cent(d[k]),
      ),
    "Pagamento não autorizado ou diferente do aprovado.",
  );
  const x = await conferir(c, u, PedidoPg.parse(a), d.data_baixa);
  exigir(
    x.assinatura === a.assinatura && doc(d.favorecido) === x.doc,
    "Dados ou favorecido divergentes. Solicite correção.",
  );
  exigir(
    d.data_baixa <= hoje() && d.comprovante,
    "Confirme a liquidação no banco e anexe o comprovante.",
  );
  if (!x.fiscal)
    exigir(
      (
        await c.query(
          "SELECT 1 FROM gov_arquivos WHERE id=$1 AND entidade=$2 AND finalidade='pagamento' AND autor=$3 AND EXISTS(SELECT 1 FROM gov_eventos WHERE alvo=$4 AND acao='comprovante' AND dados->>'id'=$1::uuid::text) FOR UPDATE",
          [d.comprovante, x.e, u.id, a.id],
        )
      ).rowCount,
      "Comprovante bancário ausente ou de outro operador.",
    );
  return { id: a.id, e: x.e };
}
export async function prepararProva(u: U, a: string, f: File) {
  const d = await one(
    "SELECT b.entidade FROM fin_autorizacoes a JOIN fin_destinos b ON b.id=a.destino WHERE a.id=$1 AND a.estado='autorizada' AND b.entidade=ANY($2::uuid[])",
    [a, await idsEntidades(u)],
  );
  exigir(d, "Autorização indisponível.");
  await acesso(u, d.entidade, tipos);
  return transaction(async (c) => {
    const id = await arquivo(
      c,
      u,
      d.entidade,
      "financeiro,admin,presidencia",
      "pagamento",
      f,
    );
    await evento(c, u, d.entidade, "pagamento", a, "comprovante", { id });
    return id;
  });
}
