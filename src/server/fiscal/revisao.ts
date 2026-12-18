import "server-only";
import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { z } from "zod";
import { fiscal, exigir } from "./arquivos";
import type { Usuario } from "../auth";
import { idsEntidades } from "../entidades";
import { vencimentoDDL } from "@/lib/ddl";
import { hojeBR } from "@/lib/periodo";
import {
  cnpjValido,
  normalizarDocumento as norm,
} from "@/lib/documentos-fiscais";
import {
  gravacaoLiberada,
  inserirTitulo,
  NovoTitulo,
} from "../finance/titulos";
const id = z.uuid(),
  dia = z.iso.date(),
  texto = z.string().trim().min(2).max(1000),
  dinheiro = z.coerce.number().min(0).max(999999999).multipleOf(0.01);
const cent = (v: number | string) => Math.round(Number(v) * 100);
export const Retencao = z.object({
  tipo: z.enum(["ISS", "INSS", "IRRF", "Contribuições", "Outro"]),
  situacao: z.enum(["retido", "nao_retido", "pendente"]),
  tomador: z.boolean(),
  base: dinheiro,
  aliquota: z.coerce.number().min(0).max(100),
  valor: dinheiro,
  fundamento: texto.min(5),
  inicio: dia,
  fim: dia,
  orgao: id.nullish(),
  guia: id.nullish(),
  vencimento: dia.nullish(),
});
export const Revisao = z.object({
  emitente: texto,
  tomador: texto,
  numero: texto.min(1),
  serie: z.string().trim(),
  competencia: dia,
  municipio: texto,
  regime: texto,
  contrato: z.string().trim().max(100).optional(),
  descricao: texto,
  bruto: dinheiro,
  desconto: dinheiro,
  ambigua: z.boolean(),
  cancelada: z.boolean(),
  itens: z.boolean(),
  ateste: texto.min(8),
  matriz: id.nullish(),
  retencoes: z.array(Retencao).min(1).max(20),
});
export const Matriz = z.object({
  entidade: id,
  regime: texto,
  municipio: texto,
  natureza: id,
  beneficiario: id,
  inicio: dia,
  fim: dia,
  regra: texto.min(8),
});
export async function aprovarMatriz(
  c: PoolClient,
  u: Usuario,
  d: z.infer<typeof Matriz>,
) {
  exigir(
    fiscal(u) &&
      u.id === process.env.CONTABILIDADE_USUARIO &&
      (await idsEntidades(u)).includes(d.entidade),
    "Exige o responsável designado da Contabilidade.",
  );
  await c.query(
    "INSERT INTO fin_matriz_fiscal(entidade_id,regime,municipio,natureza_id,beneficiario,inicio,fim,regra,contador) VALUES($1,$2,upper($3),$4,$5,$6,$7,$8,$9)",
    [
      d.entidade,
      d.regime,
      d.municipio,
      d.natureza,
      d.beneficiario,
      d.inicio,
      d.fim,
      d.regra,
      u.id,
    ],
  );
}
export function calcular(d: z.infer<typeof Revisao>) {
  exigir(
    !d.ambigua && !d.cancelada && d.itens,
    "Resolva campos ambíguos, cancelamento e divergências de itens.",
  );
  exigir(d.retencoes.length > 0, "Avalie as retenções antes da liberação.");
  const bruto = cent(d.bruto) - cent(d.desconto);
  let retido = 0;
  for (const t of d.retencoes) {
    exigir(
      t.situacao !== "pendente" &&
        t.inicio <= d.competencia &&
        d.competencia <= t.fim,
      "Retenção pendente ou fora da vigência.",
    );
    if (t.situacao === "nao_retido") {
      exigir(t.valor === 0 && !t.tomador, "Revise o indicador de retenção.");
      continue;
    }
    exigir(
      t.valor > 0 &&
        t.base > 0 &&
        Math.round((cent(t.base) * t.aliquota) / 100 + 1e-7) === cent(t.valor),
      "Confira base, alíquota informada e valor da retenção.",
    );
    if (t.tomador) {
      exigir(
        t.orgao && t.guia && t.vencimento,
        "Indique órgão, guia e vencimento.",
      );
      retido += cent(t.valor);
    }
  }
  exigir(bruto > retido, "Líquido inválido. Encaminhe à Contabilidade.");
  return { bruto, retido, liquido: bruto - retido };
}
export const evento = async (
  c: PoolClient,
  u: Usuario,
  id: string,
  acao: string,
  dados: object,
) =>
  c.query(
    "INSERT INTO fin_pareceres(documento_id,evento,dados,usuario_id) VALUES($1,$2,$3,$4)",
    [id, acao, dados, u.id],
  );
export async function conferir(
  c: PoolClient,
  u: Usuario,
  doc: string,
  d: z.infer<typeof Revisao>,
) {
  exigir(
    fiscal(u) && gravacaoLiberada(),
    "Sem liberação para integração financeira.",
  );
  const x = (
    await c.query(
      `SELECT f.*,f.apresentacao::text apresentada,f.data_emissao::text emissao,e.cnpj,a.documento,p.numero pedido,p.regra,p.decidido_em,p.id pc,p.fornecedor_id fornecedor,p.status,
 (SELECT max(data_recebimento)::text FROM cmp_recebimentos WHERE documento_fiscal_id=f.id AND status='confirmado') entrega
 FROM fin_documentos_fiscais f JOIN entidades e ON e.id=f.entidade_id JOIN parceiros a ON a.id=f.fornecedor_id
 JOIN cmp_pedidos p ON p.id IN (SELECT pedido_id FROM cmp_recebimentos WHERE documento_fiscal_id=f.id AND status='confirmado')
 WHERE f.id=$1 AND f.entidade_id=ANY($2::uuid[]) FOR UPDATE OF p,f`,
      [doc, await idsEntidades(u)],
    )
  ).rows[0];
  exigir(
    x &&
      x.estado === "pendente" &&
      !x.titulo_id &&
      x.status === "enviado" &&
      x.regra,
    "Sem entrega autorizada ou documento já processado.",
  );
  const hoje = hojeBR().iso;
  if (d.contrato) {
    const k = (
      await c.query(
        `SELECT k.id,k.valor_total,k.ativacao_situacao FROM jur_contratos k JOIN jur_partes j ON j.contrato_id=k.id WHERE k.numero=$1 AND k.entidade_id=$2 AND j.parceiro_id=$3 AND k.especie='contrato' AND k.status IN ('assinado','vigente') AND $4::date BETWEEN k.vigencia_inicio AND coalesce(k.vigencia_fim,'infinity'::date) FOR UPDATE OF k`,
        [d.contrato, x.entidade_id, x.fornecedor_id, x.emissao],
      )
    ).rows[0];
    exigir(
      k && cent(k.valor_total) >= cent(x.valor_total),
      "Contrato, vigência, parte ou limite incompatível.",
    );
    exigir(
      k.ativacao_situacao === "sem_financeiro" &&
        !(
          await c.query(
            "SELECT 1 FROM fin_titulos WHERE origem_tipo='contrato' AND origem_id=$1 AND cancelado_em IS NULL",
            [k.id],
          )
        ).rowCount,
      "Contrato com efeito financeiro próprio. Concilie o vínculo antes de criar obrigação para evitar duplicidade.",
    );
  }
  exigir(
    cnpjValido(d.emitente) &&
      norm(x.documento) === norm(d.emitente) &&
      x.fornecedor_id === x.fornecedor,
    "Fornecedor divergente ou sem CNPJ válido.",
  );
  exigir(
    cnpjValido(d.tomador) && norm(x.cnpj) === norm(d.tomador),
    "Destinatário divergente da entidade.",
  );
  exigir(
    d.numero.toUpperCase() === x.numero &&
      d.serie.toUpperCase() === x.serie &&
      x.municipio === d.municipio.toUpperCase(),
    "Número, série ou município divergente.",
  );
  const total = calcular(d);
  exigir(
    cent(x.valor_total) === total.bruto,
    "Bruto menos desconto difere do documento.",
  );
  const arqs = (
    await c.query(
      "SELECT id,hash,extracao,finalidade FROM fin_dossie WHERE documento_id=$1",
      [doc],
    )
  ).rows;
  const originais = arqs.filter((a) => a.finalidade === "original");
  exigir(
    originais.length,
    "Anexe o original. PDF de cópia não substitui o documento fiscal.",
  );
  if (x.tipo === "nfe")
    exigir(
      x.chave_acesso &&
        originais.some(
          (a) =>
            a.extracao?.tipo === "xml" &&
            a.extracao.chave === x.chave_acesso &&
            a.extracao.emitente &&
            a.extracao.tomador &&
            a.extracao.numero &&
            a.extracao.total,
        ),
      "NF-e requer o XML identificado pela chave fiscal.",
    );
  const linhas = (
    await c.query(
      `SELECT i.ordem,i.descricao,sum(l.quantidade)::float qtd,round(i.valor_total*sum(l.quantidade)/i.quantidade,2) total FROM cmp_recebimento_itens l JOIN cmp_recebimentos r ON r.id=l.recebimento_id JOIN cmp_pedido_itens i ON i.id=l.pedido_item_id WHERE r.documento_fiscal_id=$1 AND r.status='confirmado' GROUP BY i.id ORDER BY i.ordem`,
      [doc],
    )
  ).rows;
  exigir(
    linhas.length &&
      linhas.reduce((v, l) => v + cent(l.total), 0) === total.bruto,
    "Quantidades e valores da entrega não correspondem à nota. Confira recebimentos parciais.",
  );
  for (const a of originais) {
    const v = a.extracao;
    if (v?.tipo !== "xml") continue;
    if (v.instante)
      exigir(
        Date.parse(v.instante) >= new Date(x.decidido_em).getTime(),
        "Emissão anterior à autorização do pedido.",
      );
    exigir(
      !v.cancelada && !v.ambiguos.length,
      "XML com cancelamento ou dados ambíguos.",
    );
    exigir(
      v.numero &&
        v.emitente &&
        v.tomador &&
        norm(v.emitente) === norm(d.emitente) &&
        norm(v.tomador) === norm(d.tomador) &&
        v.numero === x.numero &&
        (!v.serie || v.serie === x.serie) &&
        (!v.emissao || v.emissao === x.emissao) &&
        (!v.chave || v.chave === x.chave_acesso),
      "Identificação do XML divergente.",
    );
    exigir(
      (!v.total || cent(v.total) === total.bruto) &&
        (!v.liquido || cent(v.liquido) === total.liquido) &&
        (!v.desconto || cent(v.desconto) === cent(d.desconto)),
      "Valor do XML divergente.",
    );
    if (v.itens?.length)
      exigir(
        v.itens.length === linhas.length &&
          v.itens.every(
            (it: { qtd: string }, i: number) =>
              Number(it.qtd) === linhas[i].qtd,
          ),
        "Quantidade do XML divergente.",
      );
    if (v.pedidos?.length)
      exigir(
        v.pedidos.every((n: string) => n === x.pedido),
        "Pedido indicado no XML não confere.",
      );
  }
  if (d.matriz)
    exigir(
      (
        await c.query(
          "SELECT 1 FROM fin_matriz_fiscal WHERE id=$1 AND entidade_id=$2 AND regime=$3 AND municipio=$4 AND natureza_id=$5 AND beneficiario=$6 AND $7::date BETWEEN inicio AND fim",
          [
            d.matriz,
            x.entidade_id,
            d.regime,
            x.municipio,
            x.natureza_id,
            x.fornecedor_id,
            d.competencia,
          ],
        )
      ).rowCount,
      "Matriz incompatível com a competência ou o escopo.",
    );
  const due = vencimentoDDL(x.regra, x.entrega, x.apresentada, hoje);
  const centro = (
    await c.query(
      "SELECT r.centro_custo_id FROM cmp_pedido_rateios r JOIN cmp_pedido_itens i ON i.id=r.pedido_item_id WHERE i.pedido_id=$1 GROUP BY 1 ORDER BY sum(r.valor) DESC,1 LIMIT 1",
      [x.pc],
    )
  ).rows[0].centro_custo_id;
  exigir(
    !(
      await c.query(
        "SELECT 1 FROM fin_adiantamentos a JOIN fin_titulos t ON t.id=a.titulo_id WHERE a.pedido_id=$1 AND t.cancelado_em IS NULL",
        [x.pc],
      )
    ).rowCount,
    "Adiantamento ativo exige regularização prévia. Não será criado título adicional.",
  );
  async function titulo(
    parceiro: string,
    valor: number,
    venc: string,
    ref: string,
    rotulo: string,
  ) {
    return inserirTitulo(
      c,
      u,
      NovoTitulo.parse({
        tipo: "pagar",
        entidade_id: x.entidade_id,
        parceiro_id: parceiro,
        natureza_id: x.natureza_id,
        centro_custo_id: centro,
        descricao: rotulo + " · " + x.pedido + " · " + x.numero,
        documento: x.numero,
        competencia: d.competencia,
        valor_total: valor / 100,
        parcelas: [{ vencimento: venc, valor: valor / 100 }],
        origem_tipo: "documento_fiscal",
        origem_id: ref,
        origem_descricao: x.pedido,
        chave_envio: randomUUID(),
      }),
    );
  }
  const fornecedor = await titulo(
    x.fornecedor_id,
    total.liquido,
    due,
    doc,
    "Fornecedor",
  );
  const usadas = new Set();
  for (const t of d.retencoes) {
    const tid = randomUUID();
    let guia = null;
    if (t.tomador) {
      exigir(
        t.orgao !== x.fornecedor_id &&
          !usadas.has(t.guia) &&
          arqs.some((a) => a.finalidade === "guia" && a.id === t.guia),
        "Anexe uma guia distinta para o órgão arrecadador.",
      );
      usadas.add(t.guia);
      guia = (
        await titulo(
          t.orgao!,
          cent(t.valor),
          t.vencimento!,
          doc + "#" + tid,
          "Guia " + t.tipo,
        )
      ).id;
    }
    await c.query(
      "INSERT INTO fin_retencoes(id,documento_id,dados,titulo_id,usuario_id) VALUES($1,$2,$3,$4,$5)",
      [tid, doc, t, guia, u.id],
    );
  }
  const revisao = {
    ...d,
    ...{ calculo: total, arquivos: originais.map((a) => a.hash), linhas, due },
  };
  await c.query(
    "UPDATE fin_documentos_fiscais SET estado='conferido',titulo_id=$2,titulo_situacao='gerado',revisao=$3,due=$4,conferido_por=$5,conferido_em=now() WHERE id=$1",
    [doc, fornecedor.id, revisao, due, u.id],
  );
  await evento(c, u, doc, "conferido", revisao);
  return fornecedor.id;
}
