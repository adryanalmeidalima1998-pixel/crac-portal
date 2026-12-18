import "server-only";
import { verificarCompra, ErroFornecedor } from "../fornecedores/regras";
import { z } from "zod";
import type { PoolClient } from "pg";
import type { Usuario } from "../auth";
import { query, transaction } from "../db";
import { idsEntidades } from "../entidades";
import { exigirGerencial, ErroGerencial } from "./gerencial";
import { centavos, repartirCentavos, saldoFonte } from "@/lib/finance/fontes";
import { hojeBR } from "@/lib/periodo";
const uuid = z.string().uuid(),
  data = z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  txt = z.string().trim().min(2).max(2000),
  valor = z.coerce
    .number()
    .min(0)
    .max(999999999)
    .refine(
      (v) => Math.abs(v * 100 - Math.round(v * 100)) < 0.00001,
      "Use centavos.",
    );
export const FonteForm = z.object({
  entidade_id: uuid,
  nome: txt,
  tipo: z.enum([
    "proprio",
    "patrocinio",
    "venda",
    "bilheteria",
    "socio",
    "fomento",
    "outro",
  ]),
  inicio: data,
  fim: data,
  restricoes: txt,
  conta_id: uuid,
  numero: z.string().optional(),
  orgao: z.string().optional(),
  fundamento: z.string().optional(),
  objeto: z.string().optional(),
  plano_trabalho: z.string().optional(),
  metas: z.string().optional(),
  beneficiarios: z.string().optional(),
  contrapartidas: z.string().optional(),
  valor_aprovado: valor.optional(),
  responsavel: z.string().optional(),
  documento_ref: z.string().optional(),
});
export const RubricaForm = z.object({
  programa: txt,
  gasto: txt,
  fonte_id: uuid,
  nome: txt,
  centro_id: uuid,
  natureza_id: uuid,
  inicio: data,
  fim: data,
  beneficiario_id: uuid
    .optional()
    .or(z.literal(""))
    .transform((v) => v || null),
  tipos: z.array(z.enum(["pedido", "titulo", "lancamento"])).min(1),
  valor_original: valor,
  evidencia: txt,
});
export const RateioForm = z.object({
  programa: z.string().trim().max(160),
  gasto: z.string().trim().max(160),
  origem: z.enum(["pedido", "titulo", "lancamento"]),
  id: uuid,
  linhas: z
    .array(
      z.object({
        fonte_id: uuid,
        rubrica_id: uuid
          .optional()
          .or(z.literal(""))
          .transform((v) => v || null),
        tipo: z.enum(["despesa", "liberacao", "rendimento", "restituicao"]),
        valor: valor.positive(),
        evidencia: txt,
      }),
    )
    .min(1)
    .max(50),
});
export const AditivoForm = z.object({
  fonte_id: uuid,
  rubrica_de: uuid
    .optional()
    .or(z.literal(""))
    .transform((v) => v || null),
  rubrica_para: uuid,
  valor: valor.positive(),
  vigencia: data,
  motivo: txt,
  evidencia: txt,
  chave: uuid,
});
export const DesembolsoForm = z.object({
  rubrica_id: uuid
    .or(z.literal(""))
    .optional()
    .transform((x) => x || null),
  fonte_id: uuid,
  previsto_em: data,
  valor: valor.positive(),
  condicao: txt,
  referencia: txt,
});
const aud = (c: PoolClient, u: Usuario, acao: string, id: string, d: object) =>
  c.query(
    "INSERT INTO auditoria(usuario_id,acao,alvo,detalhes) VALUES($1,$2,$3,$4)",
    [u.id, acao, id, JSON.stringify(d)],
  );
async function autor(u: Usuario) {
  if (u.trocar_senha) throw new ErroGerencial("Troque a senha.");
  exigirGerencial(u, "orcar");
  return idsEntidades(u);
}
async function fonte(c: PoolClient, id: string, ents: string[]) {
  const f = (
    await c.query(
      "SELECT *,inicio::text ini,fim::text ate FROM fin_fontes WHERE id=$1 AND entidade_id=ANY($2::uuid[]) FOR UPDATE",
      [id, ents],
    )
  ).rows[0];
  if (!f) throw new ErroGerencial("Fonte não encontrada.");
  return f;
}
export async function criarFonte(u: Usuario, d: z.infer<typeof FonteForm>) {
  const ents = await autor(u);
  if (!ents.includes(d.entidade_id) || d.fim < d.inicio)
    throw new ErroGerencial("Entidade ou vigência inválida.");
  if (
    d.tipo === "fomento" &&
    [
      "numero",
      "orgao",
      "fundamento",
      "objeto",
      "plano_trabalho",
      "metas",
      "beneficiarios",
      "contrapartidas",
      "responsavel",
      "documento_ref",
    ].some((k) => !String(d[k as keyof typeof d] ?? "").trim())
  )
    throw new ErroGerencial(
      "Preencha instrumento, plano, metas, beneficiários, contrapartidas e documentos.",
    );
  return transaction(async (c) => {
    const ct = (
      await c.query(
        "SELECT entidade_id,finalidade FROM contas WHERE id=$1 FOR SHARE",
        [d.conta_id],
      )
    ).rows[0];
    if (
      !ct ||
      ct.entidade_id !== d.entidade_id ||
      (d.tipo === "fomento" && ct.finalidade !== "fomento")
    )
      throw new ErroGerencial("Conta incompatível com a fonte.");
    const id = (
      await c.query(
        "INSERT INTO fin_fontes(entidade_id,nome,tipo,inicio,fim,restricoes,conta_id,criado_por) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id",
        [
          d.entidade_id,
          d.nome,
          d.tipo,
          d.inicio,
          d.fim,
          d.restricoes,
          d.conta_id,
          u.id,
        ],
      )
    ).rows[0].id;
    if (d.tipo === "fomento") {
      if (!d.valor_aprovado)
        throw new ErroGerencial("Informe orçamento aprovado do instrumento.");
      await c.query(
        "INSERT INTO fin_instrumentos(fonte_id,numero,orgao,fundamento,objeto,plano_trabalho,metas,beneficiarios,contrapartidas,valor_aprovado,responsavel,documento_ref) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)",
        [
          id,
          d.numero,
          d.orgao,
          d.fundamento,
          d.objeto,
          d.plano_trabalho,
          d.metas,
          d.beneficiarios,
          d.contrapartidas,
          d.valor_aprovado,
          d.responsavel,
          d.documento_ref,
        ],
      );
    }
    await aud(c, u, "fonte.criar", id, { tipo: d.tipo });
    return id;
  });
}
export async function criarRubrica(u: Usuario, d: z.infer<typeof RubricaForm>) {
  const ents = await autor(u);
  return transaction(async (c) => {
    const f = await fonte(c, d.fonte_id, ents);
    if (f.status !== "rascunho")
      throw new ErroGerencial(
        "Fonte aprovada: use aditivo; não altere o orçamento original.",
      );
    if (d.inicio < f.ini || d.fim > f.ate || d.fim < d.inicio)
      throw new ErroGerencial("Rubrica fora da vigência.");
    const ok = (
      await c.query(
        "SELECT EXISTS(SELECT 1 FROM centros_custo WHERE id=$1 AND ativo AND (entidade_id IS NULL OR entidade_id=$3)) AND EXISTS(SELECT 1 FROM categorias WHERE id=$2 AND ativo AND tipo='despesa') ok",
        [d.centro_id, d.natureza_id, f.entidade_id],
      )
    ).rows[0].ok;
    if (!ok) throw new ErroGerencial("Centro ou natureza incompatível.");
    const id = (
      await c.query(
        "INSERT INTO fin_rubricas(fonte_id,nome,centro_id,natureza_id,inicio,fim,beneficiario_id,tipos,valor_original,evidencia,programa,gasto) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id",
        [
          f.id,
          d.nome,
          d.centro_id,
          d.natureza_id,
          d.inicio,
          d.fim,
          d.beneficiario_id,
          d.tipos,
          d.valor_original,
          d.evidencia,
          d.programa,
          d.gasto,
        ],
      )
    ).rows[0].id;
    await aud(c, u, "fonte.rubrica", id, { fonte: f.id });
    return id;
  });
}
export async function designarAutoridade(
  u: Usuario,
  id: string,
  perfil: string,
  ref: string,
) {
  const ents = await autor(u);
  if (!["admin", "presidencia"].includes(perfil) || ref.trim().length < 5)
    throw new ErroGerencial(
      "Informe o perfil e a cláusula de autorização do termo.",
    );
  return transaction(async (c) => {
    const f = await fonte(c, id, ents);
    if (f.autoridade || f.status === "encerrada")
      throw new ErroGerencial("Autorização já registrada ou fonte encerrada.");
    await c.query(
      "UPDATE fin_fontes SET autoridade=$2,autorizacao_ref=$3 WHERE id=$1",
      [id, perfil, ref],
    );
    await aud(c, u, "fonte.autoridade", id, { perfil, ref });
  });
}
export async function ativarFonte(u: Usuario, id: string, evidencia: string) {
  const ents = await autor(u);
  if (evidencia.trim().length < 5)
    throw new ErroGerencial("Informe a evidência da aprovação.");
  return transaction(async (c) => {
    const f = await fonte(c, id, ents);
    if (!f.autoridade)
      throw new ErroGerencial(
        "Defina primeiro a autoridade prevista no instrumento.",
      );
    if (f.status !== "rascunho")
      throw new ErroGerencial("Fonte não está em rascunho.");
    const ct = (
      await c.query(
        "SELECT ativo,verificada_em,saldo_validado,entidade_id,finalidade FROM contas WHERE id=$1 FOR UPDATE",
        [f.conta_id],
      )
    ).rows[0];
    if (
      !ct?.ativo ||
      !ct.verificada_em ||
      !ct.saldo_validado ||
      ct.entidade_id !== f.entidade_id
    )
      throw new ErroGerencial(
        "Conta precisa estar ativa, verificada e com saldo confirmado.",
      );
    const x = (
      await c.query(
        "SELECT count(*)::int n,COALESCE(sum(valor_original),0)::text total FROM fin_rubricas WHERE fonte_id=$1",
        [id],
      )
    ).rows[0];
    if (f.tipo !== "fomento" && ct.finalidade === "fomento")
      throw new ErroGerencial("Conta exclusiva para fomento.");
    if (f.tipo === "fomento") {
      if (
        !(
          await c.query("SELECT 1 FROM fin_desembolsos WHERE fonte_id=$1", [id])
        ).rowCount
      )
        throw new ErroGerencial("Cadastre o cronograma antes de ativar.");
      const i = (
        await c.query(
          "SELECT valor_aprovado FROM fin_instrumentos WHERE fonte_id=$1",
          [id],
        )
      ).rows[0];
      if (
        !i ||
        !x.n ||
        centavos(i.valor_aprovado) !== centavos(x.total) ||
        ct.finalidade !== "fomento"
      )
        throw new ErroGerencial(
          "O orçamento das rubricas deve igualar o instrumento e a conta deve ser específica.",
        );
      if (
        (
          await c.query(
            "SELECT 1 FROM fin_fontes WHERE conta_id=$1 AND status='ativa' AND id<>$2",
            [f.conta_id, id],
          )
        ).rowCount
      )
        throw new ErroGerencial("Conta de fomento já reservada.");
    } else if (
      (
        await c.query(
          "SELECT 1 FROM fin_fontes WHERE conta_id=$1 AND tipo='fomento' AND status='ativa' AND id<>$2",
          [f.conta_id, id],
        )
      ).rowCount
    )
      throw new ErroGerencial("Conta reservada a fomento.");
    await c.query(
      "UPDATE fin_fontes SET status='ativa',evidencia=$2,aprovado_por=$3,aprovado_em=now() WHERE id=$1",
      [id, evidencia, u.id],
    );
    await aud(c, u, "fonte.ativar", id, { aprovada: true });
  });
}
export async function cadastrarDesembolso(
  u: Usuario,
  d: z.infer<typeof DesembolsoForm>,
) {
  const ents = await autor(u);
  return transaction(async (c) => {
    const f = await fonte(c, d.fonte_id, ents);
    if (
      f.status === "encerrada" ||
      d.previsto_em < f.ini ||
      d.previsto_em > f.ate
    )
      throw new ErroGerencial("Desembolso fora da vigência.");
    if (
      d.rubrica_id &&
      !(
        await c.query(
          "SELECT 1 FROM fin_rubricas WHERE id=$1 AND fonte_id=$2 AND $3::date BETWEEN inicio AND fim",
          [d.rubrica_id, f.id, d.previsto_em],
        )
      ).rowCount
    )
      throw new ErroGerencial("Confira a rubrica e a vigência do desembolso.");
    await c.query(
      "INSERT INTO fin_desembolsos(fonte_id,previsto_em,valor,condicao,referencia,rubrica_id) VALUES($1,$2,$3,$4,$5,$6)",
      [f.id, d.previsto_em, d.valor, d.condicao, d.referencia, d.rubrica_id],
    );
    await aud(c, u, "fonte.desembolso", f.id, { referencia: d.referencia });
  });
}
const raizCol = {
  pedido: "pedido_id",
  titulo: "titulo_id",
  lancamento: "lancamento_id",
} as const;
type Origem = keyof typeof raizCol;
async function raiz(c: PoolClient, origem: Origem, id: string) {
  if (origem === "pedido")
    return (
      await c.query(
        "SELECT id,entidade_id,total::text valor,data_pedido::text data,fornecedor_id parceiro,status,'despesa' tipo FROM cmp_pedidos WHERE id=$1 FOR UPDATE",
        [id],
      )
    ).rows[0];
  if (origem === "titulo")
    return (
      await c.query(
        "SELECT id,entidade_id,valor_total::text valor,competencia::text data,parceiro_id parceiro,centro_custo_id centro,natureza_id natureza,CASE WHEN cancelado_em IS NOT NULL THEN 'cancelado' ELSE 'aberto' END status,CASE WHEN tipo='pagar' THEN 'despesa' ELSE 'receita' END tipo,origem_tipo FROM fin_titulos WHERE id=$1 FOR UPDATE",
        [id],
      )
    ).rows[0];
  return (
    await c.query(
      "SELECT l.id,s.entidade_id,l.valor::text valor,l.competencia::text data,l.centro_custo_id centro,l.categoria_id natureza,l.situacao status,l.tipo,l.origem,l.conta_id,l.pagamento::text pagamento FROM lancamentos l JOIN fin_lancamentos_escopo s ON s.id=l.id WHERE l.id=$1 FOR UPDATE OF l",
      [id],
    )
  ).rows[0];
}
async function orcadoRubrica(c: PoolClient, id: string, ate = hojeBR().iso) {
  return centavos(
    (
      await c.query(
        "SELECT r.valor_original+COALESCE((SELECT sum(a.valor) FROM fin_rubrica_aditivos a WHERE a.rubrica_para=r.id AND a.vigencia<=$2::date),0)-COALESCE((SELECT sum(a.valor) FROM fin_rubrica_aditivos a WHERE a.rubrica_de=r.id AND a.vigencia<=$2::date),0) valor FROM fin_rubricas r WHERE id=$1",
        [id, ate],
      )
    ).rows[0].valor,
  );
}
async function usadoRubrica(c: PoolClient, id: string, ignorar?: string) {
  return centavos(
    (
      await c.query(
        `SELECT COALESCE(sum(r.valor),0) valor FROM fin_fonte_rateios r LEFT JOIN cmp_pedidos p ON p.id=r.pedido_id LEFT JOIN fin_titulos t ON t.id=r.titulo_id LEFT JOIN lancamentos l ON l.id=r.lancamento_id WHERE r.rubrica_id=$1 AND ($2::uuid IS NULL OR r.id<>$2) AND ((p.id IS NOT NULL AND p.status IN ('aprovado','enviado')) OR (t.id IS NOT NULL AND t.cancelado_em IS NULL) OR (l.id IS NOT NULL AND l.situacao<>'cancelado'))`,
        [id, ignorar ?? null],
      )
    ).rows[0].valor,
  );
}
export async function classificarOrigem(
  u: Usuario,
  d: z.infer<typeof RateioForm>,
) {
  const ents = await autor(u);
  return transaction(c=>classificarNaTransacao(c,u,d,ents))
}
export async function classificarNaTransacao(c:PoolClient,u:Usuario,d:z.infer<typeof RateioForm>,ents:string[]){
    const o = await raiz(c, d.origem, d.id);
    if (!o || !ents.includes(o.entidade_id))
      throw new ErroGerencial(
        "Origem fora do acesso ou sem entidade confirmada.",
      );
    if (
      d.origem === "titulo" &&
      (
        await c.query("SELECT 1 FROM fin_adiantamentos WHERE titulo_id=$1", [
          d.id,
        ])
      ).rowCount
    )
      throw new ErroGerencial(
        "Adiantamento já coberto pela reserva do pedido.",
      );
    if (
      o.status === "cancelado" ||
      o.status === "recusado" ||
      o.origem_tipo === "documento_fiscal" ||
      o.origem
    )
      throw new ErroGerencial(
        "Classifique a origem primária, não a nota/baixa derivada ou operação cancelada.",
      );
    if (
      d.origem === "pedido" &&
      !["rascunho", "devolvido", "aguardando_aprovacao"].includes(o.status)
    )
      throw new ErroGerencial("Classifique o pedido antes de aprová-lo.");
    if (
      d.origem === "titulo" &&
      (
        await c.query(
          "SELECT 1 FROM fin_baixas b JOIN fin_parcelas p ON p.id=b.parcela_id WHERE p.titulo_id=$1",
          [d.id],
        )
      ).rowCount
    )
      throw new ErroGerencial(
        "Título com baixa: não reclassificar sem saneamento.",
      );
    if (new Set(d.linhas.map((x) => x.tipo)).size !== 1)
      throw new ErroGerencial("Use um tipo de operação por origem.");
    if (
      d.linhas.reduce((a, x) => a + centavos(x.valor), 0) !== centavos(o.valor)
    )
      throw new ErroGerencial(
        "O rateio deve totalizar exatamente o valor da origem.",
      );
    if (
      (
        await c.query(
          "SELECT 1 FROM fin_fonte_rateios WHERE " + raizCol[d.origem] + "=$1",
          [d.id],
        )
      ).rowCount
    )
      throw new ErroGerencial(
        "Origem já classificada; correção exige cancelamento ou revisão formal.",
      );
    const fs = new Map();
    for (const id of [...new Set(d.linhas.map((x) => x.fonte_id))].sort())
      fs.set(id, await fonte(c, id, ents));
    const centros =
      d.origem === "pedido"
        ? (
            await c.query(
              "SELECT r.centro_custo_id centro,SUM(r.valor)::text valor FROM cmp_pedido_rateios r JOIN cmp_pedido_itens i ON i.id=r.pedido_item_id WHERE i.pedido_id=$1 GROUP BY 1",
              [d.id],
            )
          ).rows
        : [{ centro: o.centro, valor: o.valor }];
    const somaCentro = new Map<string, number>();
    const somaRub = new Map<string, number>();
    for (const l of d.linhas) {
      const f = fs.get(l.fonte_id);
      if (
        f.status !== "ativa" ||
        f.entidade_id !== o.entidade_id ||
        (l.tipo !== "restituicao" && o.data.slice(0, 10) > f.ate) ||
        o.data.slice(0, 10) < f.ini
      )
        throw new ErroGerencial(
          "Fonte incompatível, fora da vigência ou não aprovada.",
        );
      if (
        l.tipo === "despesa" &&
        f.tipo === "fomento" &&
        d.origem === "lancamento"
      )
        throw new ErroGerencial(
          "Fomento exige título com beneficiário identificado.",
        );
      if (d.origem === "pedido" && l.tipo !== "despesa")
        throw new ErroGerencial("Pedido é despesa da rubrica.");
      if (
        (o.tipo === "receita") !==
        ["liberacao", "rendimento"].includes(l.tipo)
      )
        throw new ErroGerencial("Tipo de origem incompatível.");
      if (
        d.origem === "lancamento" &&
        l.tipo === "despesa" &&
        (
          await c.query(
            "SELECT 1 FROM forn_regras WHERE entidade_id=$1 AND (fonte_id IS NULL OR fonte_id=$2) AND etapa='pagamento' AND contrato IN ('todos','direto') AND COALESCE($3::date,current_date) BETWEEN inicio AND fim",
            [f.entidade_id, f.id, o.pagamento],
          )
        ).rowCount
      )
        throw new ErroGerencial(
          "A regra exige fornecedor identificado. Use um título com parceiro.",
        );
      if (
        d.origem === "lancamento" &&
        o.status === "realizado" &&
        (!o.pagamento ||
          o.pagamento < f.ini ||
          (o.pagamento > f.ate && l.tipo !== "restituicao"))
      )
        throw new ErroGerencial("Pagamento fora da vigência.");
      if (d.origem === "lancamento" && o.conta_id !== f.conta_id)
        throw new ErroGerencial("A origem usa outra conta.");
      if (l.tipo === "despesa") {
        const r = (
          await c.query(
            "SELECT *,inicio::text ini,fim::text ate FROM fin_rubricas WHERE id=$1 AND fonte_id=$2 FOR UPDATE",
            [l.rubrica_id, l.fonte_id],
          )
        ).rows[0];
        if (
          !r ||
          (o.pagamento && (o.pagamento < r.ini || o.pagamento > r.ate)) ||
          !d.programa ||
          !d.gasto ||
          r.programa !== d.programa ||
          r.gasto !== d.gasto ||
          !r.tipos.includes(d.origem) ||
          o.data < r.ini ||
          o.data > r.ate ||
          (r.beneficiario_id && r.beneficiario_id !== o.parceiro) ||
          (o.natureza && r.natureza_id !== o.natureza) ||
          !centros.some((x) => x.centro === r.centro_id)
        )
          throw new ErroGerencial(
            "Rubrica incompatível com programa, gasto, centro, natureza, beneficiário, vigência ou tipo.",
          );
        if (d.origem === "pedido") {
          const nat = (
            await c.query(
              "SELECT natureza_padrao_id FROM cmp_parametros WHERE id=true",
            )
          ).rows[0]?.natureza_padrao_id;
          if (!nat || nat !== r.natureza_id)
            throw new ErroGerencial(
              "Natureza de compra incompatível com a rubrica.",
            );
        }
        somaCentro.set(
          r.centro_id,
          (somaCentro.get(r.centro_id) ?? 0) + centavos(l.valor),
        );
        somaRub.set(r.id, (somaRub.get(r.id) ?? 0) + centavos(l.valor));
      } else if (
        l.rubrica_id &&
        !(
          await c.query(
            "SELECT id FROM fin_rubricas WHERE fonte_id=$1 AND id=$2",
            [l.fonte_id, l.rubrica_id],
          )
        ).rowCount
      )
        throw new ErroGerencial("Atribuição de caixa de outra fonte.");
    }
    if (
      d.linhas.every((x) => x.tipo === "despesa") &&
      centros.some((x) => somaCentro.get(x.centro) !== centavos(x.valor))
    )
      throw new ErroGerencial("Rateios de centro não fecham com a origem.");
    for (const [id, v] of somaRub) {
      const datas = (
        await c.query(
          "SELECT DISTINCT vigencia::text dia FROM fin_rubrica_aditivos WHERE rubrica_de=$1 AND vigencia>$2",
          [id, o.data],
        )
      ).rows;
      const usado = await usadoRubrica(c, id);
      for (const dia of [o.data, ...datas.map((x) => x.dia)])
        if (usado + v > (await orcadoRubrica(c, id, dia)))
          throw new ErroGerencial("Orçamento da rubrica insuficiente.");
    }
    for (const l of d.linhas)
      await c.query(
        "INSERT INTO fin_fonte_rateios(fonte_id,rubrica_id," +
          raizCol[d.origem] +
          ",tipo,valor,evidencia,criado_por,programa,gasto,rubrica_caixa_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",
        [
          l.fonte_id,
          l.tipo === "despesa" ? l.rubrica_id : null,
          d.id,
          l.tipo,
          l.valor,
          l.evidencia,
          u.id,
          l.tipo === "despesa" ? d.programa : null,
          l.tipo === "despesa" ? d.gasto : null,
          l.tipo === "despesa" ? null : l.rubrica_id,
        ],
      );
    if (d.origem === "pedido")
      try {
        await verificarCompra(c, d.id);
      } catch (e) {
        if (e instanceof ErroFornecedor) throw new ErroGerencial(e.message);
        throw e;
      }
    if (d.origem === "lancamento" && o.status === "realizado")
      for (const id of fs.keys()) {
        await conferirCaixa(c, id);
        if (o.pagamento > fs.get(id).ate && d.linhas[0].tipo !== "restituicao")
          throw new ErroGerencial("Pagamento fora da vigência.");
      }
    await aud(c, u, "fonte.classificar", d.id, {
      origem: d.origem,
      linhas: d.linhas.length,
    });

}
export async function aprovarAditivo(
  u: Usuario,
  d: z.infer<typeof AditivoForm>,
) {
  const ents = await autor(u);
  return transaction(async (c) => {
    const f = await fonte(c, d.fonte_id, ents);
    if (f.status !== "ativa" || d.vigencia < f.ini || d.vigencia > f.ate)
      throw new ErroGerencial("Fonte ou vigência inválida.");
    if (
      (
        await c.query(
          "SELECT 1 FROM fin_rubrica_aditivos WHERE chave=$1 AND fonte_id=$2",
          [d.chave, f.id],
        )
      ).rowCount
    )
      return;
    if (!f.autoridade || u.perfil !== f.autoridade || !f.autorizacao_ref)
      throw new ErroGerencial(
        "Exige autorização pelo perfil indicado no instrumento.",
      );
    const ids = [d.rubrica_para, ...(d.rubrica_de ? [d.rubrica_de] : [])];
    const rr = await c.query(
      "SELECT id,programa FROM fin_rubricas WHERE fonte_id=$1 AND id=ANY($2::uuid[]) ORDER BY id FOR UPDATE",
      [f.id, ids],
    );
    if (new Set(rr.rows.map((x) => x.programa)).size > 1)
      throw new ErroGerencial(
        "Programas distintos. Não transfira verba para outro objeto.",
      );
    if (rr.rowCount !== ids.length || d.rubrica_de === d.rubrica_para)
      throw new ErroGerencial("Rubricas não pertencem à mesma fonte.");
    if (d.rubrica_de) {
      const datas = (
        await c.query(
          "SELECT DISTINCT vigencia::text dia FROM fin_rubrica_aditivos WHERE rubrica_de=$1 AND vigencia>$2",
          [d.rubrica_de, d.vigencia],
        )
      ).rows;
      for (const dia of [d.vigencia, ...datas.map((x) => x.dia)])
        if (
          (await orcadoRubrica(c, d.rubrica_de, dia)) -
            (await usadoRubrica(c, d.rubrica_de)) <
          centavos(d.valor)
        )
          throw new ErroGerencial("Remanejamento compromete saldo reservado.");
    }
    await c.query(
      "INSERT INTO fin_rubrica_aditivos(fonte_id,rubrica_de,rubrica_para,valor,vigencia,motivo,evidencia,aprovado_por,chave) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)",
      [
        f.id,
        d.rubrica_de,
        d.rubrica_para,
        d.valor,
        d.vigencia,
        d.motivo,
        d.evidencia,
        u.id,
        d.chave,
      ],
    );
    await aud(c, u, "fonte.aditivo", f.id, { valor: d.valor });
  });
}
/** Retorna rateios de raiz do título, inclusive nota de pedido já recebido. */
export async function rateiosTitulo(c: PoolClient, id: string) {
  return (
    await c.query(
      `SELECT r.id,r.fonte_id,r.rubrica_id,r.tipo,r.valor::text valor,f.conta_id,f.status,f.inicio::text inicio,f.fim::text fim,
 COALESCE((SELECT sum(x.valor) FROM fin_fonte_baixas x JOIN fin_baixas b ON b.id=x.baixa_id WHERE x.rateio_id=r.id AND b.estornada_em IS NULL),0)::text pago
 FROM fin_fonte_rateios r JOIN fin_fontes f ON f.id=r.fonte_id JOIN fin_titulos t ON t.id=$1 WHERE r.titulo_id=t.id OR r.pedido_id IN(SELECT rec.pedido_id FROM cmp_recebimentos rec WHERE t.origem_tipo='documento_fiscal' AND rec.documento_fiscal_id::text=split_part(t.origem_id,'#',1) AND rec.status='confirmado' UNION SELECT pedido_id FROM fin_adiantamentos WHERE titulo_id=t.id) ORDER BY r.id`,
      [id],
    )
  ).rows;
}
export async function prepararBaixaFonte(
  c: PoolClient,
  id: string,
  conta: string | null,
  dataBaixa: string,
  valor: number,
  ajustes: boolean,
) {
  const ad = (
    await c.query(
      `SELECT a.pedido_id,a.limite,t.valor_total,COALESCE((SELECT sum(b.valor) FROM fin_baixas b JOIN fin_parcelas pc ON pc.id=b.parcela_id WHERE pc.titulo_id=t.id AND b.estornada_em IS NULL),0) pago,COALESCE((SELECT sum(d.valor_total) FROM fin_documentos_fiscais d WHERE d.titulo_id=t.id),0) faturado FROM fin_adiantamentos a JOIN fin_titulos t ON t.id=a.titulo_id WHERE t.id=$1 FOR UPDATE OF t`,
      [id],
    )
  ).rows[0];
  if (
    ad &&
    centavos(ad.pago) + centavos(valor) >
      Math.max(centavos(ad.limite), centavos(ad.faturado))
  )
    throw new ErroGerencial(
      "Valor excede o adiantamento autorizado ou faturado.",
    );
  const pre = await rateiosTitulo(c, id);
  if (!pre.length) {
    if (
      conta &&
      (
        await c.query(
          "SELECT 1 FROM contas WHERE id=$1 AND finalidade='fomento'",
          [conta],
        )
      ).rowCount
    )
      throw new ErroGerencial("Conta de fomento exige rateio autorizado.");
    return [];
  }
  if (!conta || ajustes)
    throw new ErroGerencial(
      "Pagamento vinculado exige conta e valores sem ajustes; retenções/juros precisam de política aprovada.",
    );
  // Serializa por fonte, inclusive quando duas parcelas/pedidos competem pelo mesmo dinheiro.
  for (const f of [...new Set(pre.map((x) => x.fonte_id))].sort())
    await c.query("SELECT 1 FROM fin_fontes WHERE id=$1 FOR UPDATE", [f]);
  const rs = await rateiosTitulo(c, id);
  const elegiveis = rs.filter(
    (r) =>
      r.conta_id === conta &&
      r.status === "ativa" &&
      dataBaixa >= r.inicio &&
      (dataBaixa <= r.fim || r.tipo === "restituicao"),
  );
  if (!elegiveis.length)
    throw new ErroGerencial(
      "Conta, fonte ou período não autorizado para este objeto.",
    );
  const rateio = repartirCentavos(
    centavos(valor),
    elegiveis.map((r) => ({
      id: r.id,
      restante: Math.max(0, centavos(r.valor) - centavos(r.pago)),
    })),
  ).filter((x) => x.valor > 0);
  const invalidos = await c.query(
    `SELECT 1 FROM fin_fonte_rateios r JOIN fin_rubricas k ON k.id=r.rubrica_id JOIN fin_titulos t ON t.id=$2
 LEFT JOIN cmp_pedidos p ON p.id=r.pedido_id WHERE r.id=ANY($1::uuid[]) AND ($3::date NOT BETWEEN k.inicio AND k.fim OR k.natureza_id<>t.natureza_id OR k.beneficiario_id IS NOT NULL AND k.beneficiario_id<>t.parceiro_id OR p.id IS NULL AND k.centro_id<>t.centro_custo_id OR p.id IS NOT NULL AND (p.fornecedor_id<>t.parceiro_id AND NOT EXISTS (SELECT 1 FROM fin_retencoes rt JOIN fin_documentos_fiscais d ON d.id=rt.documento_id WHERE rt.titulo_id=t.id AND d.fornecedor_id=p.fornecedor_id AND rt.dados->>'orgao'=t.parceiro_id::text) OR p.status NOT IN ('aprovado','enviado')) OR k.programa IS DISTINCT FROM r.programa OR k.gasto IS DISTINCT FROM r.gasto)`,
    [rateio.map((x) => x.id), id, dataBaixa],
  );
  if (invalidos.rowCount)
    throw new ErroGerencial(
      "Pagamento fora da matriz de elegibilidade da rubrica.",
    );
  for (const f of [...new Set(elegiveis.map((x) => x.fonte_id))]) {
    const ids = elegiveis
      .filter(
        (x) => x.fonte_id === f && ["despesa", "restituicao"].includes(x.tipo),
      )
      .map((x) => x.id);
    const saida = rateio
      .filter((x) => ids.includes(x.id))
      .reduce((a, x) => a + x.valor, 0);
    if (saida > 0) {
      const saldo = await caixaFonte(c, f, dataBaixa);
      if (saldo === null || saida > saldo)
        throw new ErroGerencial(
          "Fonte sem disponibilidade de caixa vinculada suficiente.",
        );
    }
  }
  return rateio;
}
export async function conferirCaixa(c: PoolClient, id: string) {
  try {
    await c.query("SELECT fin_checar_caixa($1)", [id]);
  } catch {
    throw new ErroGerencial(
      "Caixa insuficiente ou vinculado a outro objeto na data selecionada.",
    );
  }
}
async function caixaFonte(c: PoolClient, id: string, dia = "infinity") {
  const x = (
    await c.query(
      "SELECT COALESCE(sum(CASE WHEN tipo IN ('liberacao','rendimento') THEN valor ELSE -valor END),0) saldo FROM fin_movimento_fonte WHERE fonte_id=$1 AND dia<=$2::date",
      [id, dia],
    )
  ).rows[0];
  return centavos(x.saldo);
}
export async function verificarPedidoFonte(c: PoolClient, id: string) {
  const r = (
    await c.query(
      "SELECT p.total::text total,COALESCE(sum(r.valor),0)::text rateado,count(r.id)::int n FROM cmp_pedidos p LEFT JOIN fin_fonte_rateios r ON r.pedido_id=p.id WHERE p.id=$1 GROUP BY p.id",
      [id],
    )
  ).rows[0];
  if (!r?.n) return;
  const ped=(await c.query("SELECT status FROM cmp_pedidos WHERE id=$1 FOR UPDATE",[id])).rows[0]
  if(ped.status==="aguardando_aprovacao"){
    // Serializa a efetiva reserva por fonte. Minutas não consomem orçamento.
    const partes=(await c.query(`SELECT fonte_id,rubrica_id,sum(valor)::text v FROM fin_fonte_rateios WHERE pedido_id=$1 GROUP BY 1,2 ORDER BY 1,2`,[id])).rows
    for(const x of partes){
      const f=(await c.query("SELECT status, $2::date BETWEEN inicio AND fim vigente FROM fin_fontes WHERE id=$1 FOR UPDATE",[x.fonte_id,hojeBR().iso])).rows[0]
      if(!f.vigente||f.status!=="ativa")throw new ErroGerencial("Fonte fora da vigência na autorização.")
      if(!x.rubrica_id)continue
      const dias=(await c.query("SELECT DISTINCT vigencia::text dia FROM fin_rubrica_aditivos WHERE rubrica_de=$1 AND vigencia>$2",[x.rubrica_id,hojeBR().iso])).rows
      const usado=await usadoRubrica(c,x.rubrica_id)
      for(const dia of [hojeBR().iso,...dias.map(y=>y.dia)])if(usado+centavos(x.v)>await orcadoRubrica(c,x.rubrica_id,dia))throw new ErroGerencial("Saldo da rubrica insuficiente ao autorizar.")
    }
  }
  if (centavos(r.total) !== centavos(r.rateado))
    throw new ErroGerencial("O pedido foi alterado depois do rateio.");
  const centros = (
    await c.query(
      "SELECT i.pedido_id,r.centro_custo_id centro,sum(r.valor)::text valor FROM cmp_pedido_rateios r JOIN cmp_pedido_itens i ON i.id=r.pedido_item_id WHERE i.pedido_id=$1 GROUP BY 1,2",
      [id],
    )
  ).rows;
  const aloc = (
    await c.query(
      "SELECT k.centro_id centro,sum(r.valor)::text valor FROM fin_fonte_rateios r JOIN fin_rubricas k ON k.id=r.rubrica_id WHERE r.pedido_id=$1 GROUP BY 1",
      [id],
    )
  ).rows;
  if (
    centros.length !== aloc.length ||
    centros.some(
      (x) =>
        !aloc.some(
          (y) =>
            y.centro === x.centro && centavos(y.valor) === centavos(x.valor),
        ),
    )
  )
    throw new ErroGerencial("Rateios de centro mudaram após classificação.");
  const invalida = (
    await c.query(
      "SELECT 1 FROM fin_fonte_rateios r JOIN fin_fontes f ON f.id=r.fonte_id JOIN fin_rubricas k ON k.id=r.rubrica_id JOIN cmp_pedidos p ON p.id=r.pedido_id WHERE r.pedido_id=$1 AND (f.status<>'ativa' OR f.entidade_id<>p.entidade_id OR k.programa IS DISTINCT FROM r.programa OR k.gasto IS DISTINCT FROM r.gasto OR k.natureza_id IS DISTINCT FROM (SELECT natureza_padrao_id FROM cmp_parametros WHERE id) OR p.data_pedido NOT BETWEEN k.inicio AND k.fim OR (k.beneficiario_id IS NOT NULL AND k.beneficiario_id<>p.fornecedor_id))",
      [id],
    )
  ).rowCount;
  if (invalida)
    throw new ErroGerencial("Política de fonte não permite aprovação.");
}
export async function painelFontes(u: Usuario) {
  exigirGerencial(u, "ver");
  const ents = await idsEntidades(u);
  const [
    fs,
    rs,
    origens,
    rateios,
    baixas,
    cronograma,
    aditivos,
    extratos,
    adiantaveis,
  ] = await Promise.all([
    query<any>(
      "SELECT f.*,f.inicio::text inicio_texto,f.fim::text fim_texto,e.nome_curto entidade,e.cnpj,c.nome conta,i.numero,i.orgao,i.objeto,i.fundamento,i.plano_trabalho,i.metas,i.beneficiarios,i.contrapartidas,i.responsavel,i.documento_ref,i.valor_aprovado::text instrumento_valor FROM fin_fontes f JOIN entidades e ON e.id=f.entidade_id JOIN contas c ON c.id=f.conta_id LEFT JOIN fin_instrumentos i ON i.fonte_id=f.id WHERE f.entidade_id=ANY($1::uuid[]) ORDER BY f.nome",
      [ents],
    ),
    query<any>(
      `SELECT r.*,r.valor_original::text original,r.inicio::text ini,r.fim::text ate,(SELECT SUM(o.valor) FROM fin_orcamento o WHERE o.entidade_id=f.entidade_id AND o.centro_custo_id=r.centro_id AND o.natureza_id=r.natureza_id AND o.competencia BETWEEN date_trunc('month',r.inicio) AND r.fim) orcamento_clube,c.nome centro,k.nome natureza,(r.valor_original+COALESCE((SELECT sum(a.valor) FROM fin_rubrica_aditivos a WHERE a.rubrica_para=r.id AND a.vigencia<=current_date),0)-COALESCE((SELECT sum(a.valor) FROM fin_rubrica_aditivos a WHERE a.rubrica_de=r.id AND a.vigencia<=current_date),0))::text atualizado FROM fin_rubricas r JOIN fin_fontes f ON f.id=r.fonte_id JOIN centros_custo c ON c.id=r.centro_id JOIN categorias k ON k.id=r.natureza_id WHERE f.entidade_id=ANY($1::uuid[])`,
      [ents],
    ),
    query<any>(
      `SELECT 'pedido' origem,p.id,p.numero descricao,p.entidade_id,p.total::text valor,p.status FROM cmp_pedidos p WHERE p.entidade_id=ANY($1::uuid[]) AND p.status NOT IN ('cancelado','recusado')
 UNION ALL SELECT 'titulo',t.id,t.numero,t.entidade_id,t.valor_total::text,'aberto' FROM fin_titulos t WHERE t.entidade_id=ANY($1::uuid[]) AND t.cancelado_em IS NULL AND t.origem_tipo<>'documento_fiscal' AND NOT EXISTS(SELECT 1 FROM fin_adiantamentos ad WHERE ad.titulo_id=t.id)
 UNION ALL SELECT 'lancamento',l.id,l.descricao,s.entidade_id,l.valor::text,l.situacao FROM lancamentos l JOIN fin_lancamentos_escopo s ON s.id=l.id WHERE s.entidade_id=ANY($1::uuid[]) AND l.origem IS NULL AND l.situacao<>'cancelado'`,
      [ents],
    ),
    query<any>(
      `SELECT r.*,r.valor::text alocado,COALESCE(p.status,t.cancelado_em::text,l.situacao) estado,
 CASE WHEN p.id IS NOT NULL THEN p.status IN ('aprovado','enviado') WHEN t.id IS NOT NULL THEN t.cancelado_em IS NULL ELSE l.situacao='previsto' END compromisso,
 CASE WHEN l.situacao='realizado' THEN r.valor ELSE 0 END::text realizado_lanc,
 CASE WHEN l.situacao='realizado' AND EXISTS(SELECT 1 FROM fin_extrato_linhas x WHERE x.lancamento_id=l.id AND x.situacao='conciliado') THEN r.valor ELSE 0 END::text conciliado_lanc,
 CASE WHEN p.id IS NOT NULL THEN p.total WHEN t.id IS NOT NULL THEN t.valor_total ELSE l.valor END::text total_origem
 FROM fin_fonte_rateios r JOIN fin_fontes f ON f.id=r.fonte_id LEFT JOIN cmp_pedidos p ON p.id=r.pedido_id LEFT JOIN fin_titulos t ON t.id=r.titulo_id LEFT JOIN lancamentos l ON l.id=r.lancamento_id WHERE f.entidade_id=ANY($1::uuid[])`,
      [ents],
    ),
    query<any>(
      `SELECT x.rateio_id,sum(x.valor)::text valor,sum(x.valor) FILTER(WHERE ex.situacao='conciliado')::text conciliado FROM fin_fonte_baixas x JOIN fin_baixas b ON b.id=x.baixa_id JOIN fin_fonte_rateios r ON r.id=x.rateio_id JOIN fin_fontes f ON f.id=r.fonte_id LEFT JOIN fin_extrato_linhas ex ON ex.lancamento_id=b.lancamento_id WHERE f.entidade_id=ANY($1::uuid[]) AND b.estornada_em IS NULL GROUP BY x.rateio_id`,
      [ents],
    ),
    query<any>(
      "SELECT d.*,d.previsto_em::text data FROM fin_desembolsos d JOIN fin_fontes f ON f.id=d.fonte_id WHERE f.entidade_id=ANY($1::uuid[]) ORDER BY d.previsto_em",
      [ents],
    ),
    query<any>(
      "SELECT a.*,a.vigencia::text data,r.nome destino FROM fin_rubrica_aditivos a JOIN fin_fontes f ON f.id=a.fonte_id JOIN fin_rubricas r ON r.id=a.rubrica_para WHERE f.entidade_id=ANY($1::uuid[]) ORDER BY a.criado_em DESC",
      [ents],
    ),
    query<any>(
      `SELECT f.id fonte_id,c.saldo_inicial::text inicial,c.data_saldo_inicial::text data_inicial,c.saldo_validado,
 COUNT(x.id)::int linhas,COUNT(x.id) FILTER(WHERE x.situacao<>'conciliado')::int pendentes,
 SUM(x.valor)::text movimento,MAX(x.data)::text ultima
 FROM fin_fontes f JOIN contas c ON c.id=f.conta_id LEFT JOIN fin_extrato_linhas x ON x.conta_id=c.id AND x.data>=c.data_saldo_inicial
 WHERE f.entidade_id=ANY($1::uuid[]) AND f.tipo='fomento' GROUP BY f.id,c.id`,
      [ents],
    ),
    query<any>(
      `SELECT p.id,p.numero,p.total::text valor FROM cmp_pedidos p WHERE p.entidade_id=ANY($1::uuid[]) AND p.status IN ('aprovado','enviado') AND EXISTS(SELECT 1 FROM fin_fonte_rateios WHERE pedido_id=p.id) AND NOT EXISTS(SELECT 1 FROM cmp_recebimentos WHERE pedido_id=p.id AND status='confirmado') AND NOT EXISTS(SELECT 1 FROM fin_adiantamentos a JOIN fin_titulos t ON t.id=a.titulo_id WHERE a.pedido_id=p.id AND t.cancelado_em IS NULL)`,
      [ents],
    ),
  ]);
  const bm = new Map(baixas.map((x) => [x.rateio_id, x]));
  const linhas = rateios.map((r) => {
    const baixa = bm.get(r.id),
      real = centavos(baixa?.valor ?? 0) + centavos(r.realizado_lanc ?? 0);
    return {
      ...r,
      real,
      reservado:
        !r.compromisso &&
        ["rascunho", "devolvido", "aguardando_aprovacao"].includes(r.estado)
          ? centavos(r.alocado)
          : 0,
      comp: r.compromisso ? Math.max(0, centavos(r.alocado) - real) : 0,
      conciliado:
        centavos(baixa?.conciliado ?? 0) + centavos(r.conciliado_lanc ?? 0),
    };
  });
  return {
    adiantaveis,
    fontes: fs.map((f) => {
      const l = linhas.filter((r) => r.fonte_id === f.id);
      const soma = (tipo: string) =>
        l.filter((r) => r.tipo === tipo).reduce((a, r) => a + r.real, 0);
      const liberado = soma("liberacao"),
        rendimentos = soma("rendimento"),
        realizado = soma("despesa"),
        restituicoes = soma("restituicao");
      const extrato = extratos.find((x) => x.fonte_id === f.id);
      const saldoExtrato =
        extrato?.saldo_validado && extrato.linhas > 0 && extrato.pendentes === 0
          ? centavos(extrato.inicial) + centavos(extrato.movimento)
          : null;
      return {
        ...f,
        saldoExtrato,
        extratoUltima: extrato?.ultima ?? null,
        extratoPendentes: extrato?.pendentes ?? null,
        liberado,
        rendimentos,
        realizado,
        restituicoes,
        saldo: saldoFonte(liberado, rendimentos, realizado, restituicoes),
        comprometido: l
          .filter((r) => r.tipo === "despesa")
          .reduce((a, r) => a + r.comp, 0),
        conciliado: l.reduce(
          (a, r) =>
            a +
            (["liberacao", "rendimento"].includes(r.tipo)
              ? r.conciliado
              : -r.conciliado),
          0,
        ),
        previsto: cronograma
          .filter((x) => x.fonte_id === f.id)
          .reduce((a, x) => a + centavos(x.valor), 0),
      };
    }),
    rubricas: rs.map((r) => ({
      ...r,
      ...caixaRubrica(linhas, r.id),
      previsto: cronograma
        .filter((x) => x.rubrica_id === r.id)
        .reduce((a, x) => a + centavos(x.valor), 0),
      realizado: linhas
        .filter((x) => x.rubrica_id === r.id)
        .reduce((a, x) => a + x.real, 0),
      reservado: linhas
        .filter((x) => x.rubrica_id === r.id)
        .reduce((a, x) => a + x.reservado, 0),
      comprometido: linhas
        .filter((x) => x.rubrica_id === r.id)
        .reduce((a, x) => a + x.comp, 0),
    })),
    origens: origens.filter(
      (o) =>
        !rateios.some(
          (r) =>
            r.pedido_id === o.id ||
            r.titulo_id === o.id ||
            r.lancamento_id === o.id,
        ),
    ),
    rateios: linhas,
    cronograma,
    aditivos,
  };
}

export async function encerrarFonte(u: Usuario, id: string, evidencia: string) {
  const ents = await autor(u);
  if (evidencia.trim().length < 5)
    throw new ErroGerencial("Informe evidência do encerramento.");
  return transaction(async (c) => {
    const f = await fonte(c, id, ents);
    if (f.status !== "ativa") throw new ErroGerencial("Fonte não ativa.");
    const aberto = (
      await c.query(
        `SELECT 1 FROM fin_fonte_rateios r LEFT JOIN cmp_pedidos p ON p.id=r.pedido_id LEFT JOIN fin_titulos t ON t.id=r.titulo_id LEFT JOIN lancamentos l ON l.id=r.lancamento_id
 WHERE r.fonte_id=$1 AND ((p.id IS NOT NULL AND p.status NOT IN ('cancelado','recusado') AND (p.status_recebimento<>'recebido' OR r.valor>COALESCE((SELECT sum(x.valor) FROM fin_fonte_baixas x JOIN fin_baixas b ON b.id=x.baixa_id WHERE x.rateio_id=r.id AND b.estornada_em IS NULL),0))) OR(t.id IS NOT NULL AND t.cancelado_em IS NULL AND r.valor>COALESCE((SELECT sum(x.valor) FROM fin_fonte_baixas x JOIN fin_baixas b ON b.id=x.baixa_id WHERE x.rateio_id=r.id AND b.estornada_em IS NULL),0)) OR l.situacao='previsto') LIMIT 1`,
        [id],
      )
    ).rowCount;
    if (aberto)
      throw new ErroGerencial("Existem reservas ou compromissos em aberto.");
    if ((await caixaFonte(c, id)) !== 0)
      throw new ErroGerencial(
        "Regularize o saldo vinculado por devolução ou destinação autorizada.",
      );
    if (f.tipo === "fomento") {
      if (
        (
          await c.query(
            "SELECT 1 FROM fin_movimento_fonte v WHERE v.fonte_id=$1 AND NOT EXISTS(SELECT 1 FROM fin_extrato_linhas e WHERE e.lancamento_id=v.lancamento_id AND e.conta_id=$2 AND e.situacao='conciliado')",
            [id, f.conta_id],
          )
        ).rowCount
      )
        throw new ErroGerencial("Há movimentos sem conciliação bancária.");

      const x = (
        await c.query(
          "SELECT count(x.id)::int n,count(x.id) FILTER(WHERE x.situacao<>'conciliado')::int pend,(c.saldo_inicial+COALESCE(sum(x.valor),0))::text saldo FROM contas c LEFT JOIN fin_extrato_linhas x ON x.conta_id=c.id AND x.data>=c.data_saldo_inicial WHERE c.id=$1 AND c.saldo_validado GROUP BY c.id",
          [f.conta_id],
        )
      ).rows[0];
      if (!x || !x.n || x.pend || centavos(x.saldo) !== 0)
        throw new ErroGerencial(
          "Encerramento exige extrato conciliado e saldo conferido.",
        );
    }
    await c.query("UPDATE fin_fontes SET status='encerrada' WHERE id=$1", [id]);
    await aud(c, u, "fonte.encerrar", id, { evidencia });
  });
}

function caixaRubrica(linhas: any[], id: string) {
  const l = linhas.filter(
    (x) => x.rubrica_caixa_id === id || x.rubrica_id === id,
  );
  const soma = (tipo: string) =>
    l.filter((x) => x.tipo === tipo).reduce((s, x) => s + x.real, 0);
  const entrada = soma("liberacao"),
    juros = soma("rendimento"),
    devolvido = soma("restituicao");
  return {
    entrada,
    juros,
    devolvido,
    vinculado: saldoFonte(entrada, juros, soma("despesa"), devolvido),
    conciliado: l.reduce(
      (s, x) =>
        s +
        (["liberacao", "rendimento"].includes(x.tipo)
          ? x.conciliado
          : -x.conciliado),
      0,
    ),
  };
}
