import { passo as p, type Modelo, type Dados } from "./motor";
import { cent, exigir } from "./base";
import {
  inserirTitulo,
  NovoTitulo,
  gravacaoLiberada,
} from "../finance/titulos";
import { RateioForm, classificarNaTransacao } from "../finance/fontes";
import { randomUUID } from "node:crypto";
const fin = "financeiro",
  pre = "presidencia",
  leitura = "presidencia,financeiro";
export function simular(d: Dados) {
  const numero = (k: string) => {
    exigir(
      d[k] !== undefined && d[k] !== "" && Number.isFinite(+d[k]) && +d[k] >= 0,
      "Componente sem valor confirmado — " + k,
    );
    return cent(d[k]);
  };
  const bruto = [
    "salario",
    "imagem",
    "moradia",
    "alimentacao",
    "viagem",
    "premio",
    "outros",
  ].reduce((a, k) => a + numero(k), 0);
  exigir(!numero("premio") || d.evento, "Premiação exige evento comprovado.");
  exigir(
    !numero("imagem") ||
      (d.contratoImagem && numero("imagem") <= numero("tetoImagem")),
    "Confira teto e contrato de imagem.",
  );
  const liquido =
    bruto - numero("desconto") - numero("retencoes") - numero("adiantamento");
  exigir(liquido > 0, "Líquido não elegível.");
  return { bruto, liquido, custo: bruto + numero("encargos") };
}
export const composicao: Modelo = {
  nome: "Composição e fechamento de folha",
  grupo: 12,
  leitura,
  rota: "/folha",
  texto:
    "Simulação em reais. Informe zeros confirmados. Nenhum percentual é presumido. Use uma única origem para cada componente. Prestadores PJ e autônomos seguem pela Central Fiscal.",
  passos: [
    p(
      "",
      "prévia",
      "Simular competência",
      fin,
      "vinculo:Vínculo:vinculo|competencia:Primeiro dia da competência:date|rubrica:Fonte e rubrica:rubrica|regime:Regime|criterio:Base, incidência e regra por componente:area|" +
        [
          "salario",
          "imagem",
          "tetoImagem",
          "moradia",
          "alimentacao",
          "viagem",
          "premio",
          "outros",
          "desconto",
          "adiantamento",
          "retencoes",
          "encargos",
        ]
          .map((k) => k + ":" + k + ":number")
          .join("|") +
        "|contratoImagem:Direito de imagem:contrato:?|evento:Evento aprovado:file:?|detalhe:Discriminação e referências:area",
    ),
    p(
      "prévia",
      "revisada",
      "Validar cálculo oficial",
      fin,
      "oficial:Demonstrativo da Contabilidade:file|brutoOficial:Bruto oficial:number|liquidoOficial:Líquido oficial:number|custoOficial:Custo oficial:number|fundamento:Versão e aprovadores jurídico e contábil|guias:Guias, retenções e descontos comprovados:file:?|vencimento:Vencimento:date",
      true,
    ),
    p(
      "revisada",
      "aprovada",
      "Autorizar fechamento",
      pre,
      "parecer:Autorização formal",
      true,
    ),
    p(
      "aprovada",
      "fechada",
      "Fechar e encaminhar título",
      fin,
      "origem:Origem exclusiva:=folha",
    ),
    p(
      "prévia,revisada,aprovada",
      "devolvida",
      "Devolver para nova versão",
      pre,
      "parecer:Motivo",
    ),
  ],
  async validar({ c, e, d, u, id, acao }) {
    if (acao === "devolvida") return;
    const v = (
      await c.query(
        `SELECT v.*,p.nome,p.id parceiro,a.atleta,k.titulo_id,k.valor_total FROM rh_vinculos v JOIN rh_admissoes a ON a.vinculo=v.id JOIN rh_colaboradores h ON h.id=v.colaborador_id JOIN parceiros p ON p.id=h.parceiro_id JOIN jur_contratos k ON k.id=v.contrato_id WHERE h.entidade_id=$1 AND v.id=$2 AND v.tipo NOT IN('pj','autonomo') AND k.status IN ('assinado','vigente') AND a.formalizada IS NOT NULL AND v.inicio<($3::date+interval '1 month') AND (v.fim IS NULL OR v.fim>$3) FOR UPDATE OF v,k`,
        [e, d.vinculo, d.competencia],
      )
    ).rows[0];
    exigir(
      v && d.competencia.endsWith("-01") && !v.titulo_id,
      "Confira competência, origem exclusiva e vínculo formalizado.",
    );
    const s = simular(d);
    d.objeto = v.nome + " · " + d.competencia;
    for (const [k, n] of Object.entries(s)) d[k] = (n / 100).toFixed(2);
    if (acao === "prévia") return;
    exigir(
      ["bruto", "liquido", "custo"].every(
        (k) => cent(d[k]) === cent(d[k + "Oficial"]),
      ) && d.fundamento.length >= 8,
      "Divergência com a Contabilidade ou regra pendente.",
    );
    exigir(
      !(+d.adiantamento || +d.desconto || +d.retencoes || +d.encargos) ||
        d.guias,
      "Falta evidência de guias ou descontos.",
    );
    if (+d.imagem)
      exigir(
        (
          await c.query(
            "SELECT 1 FROM jur_contratos k JOIN jur_partes j ON j.contrato_id=k.id WHERE k.id=$1 AND j.parceiro_id=$2 AND k.titulo_id IS NULL AND k.id<>$3 AND k.entidade_id=$4 AND k.status IN('assinado','vigente') FOR UPDATE OF k",
            [d.contratoImagem, v.parceiro, v.contrato_id, e],
          )
        ).rowCount,
        "Origem de imagem já titulada ou incompatível.",
      );
    if (acao !== "fechada") return;
    exigir(gravacaoLiberada(), "Gravação financeira desativada.");
    const r = (
      await c.query("SELECT * FROM fin_rubricas WHERE id=$1 AND centro_id=$2", [
        d.rubrica,
        v.centro_custo_id,
      ])
    ).rows[0];
    exigir(r, "Rubrica incompatível com lotação.");
    await c.query(
      "INSERT INTO folha_meses(competencia,aba) VALUES($1,'Formalizada') ON CONFLICT DO NOTHING",
      [d.competencia],
    );
    const mes = (
      await c.query(
        "SELECT id FROM folha_meses WHERE competencia=$1 AND NOT fechado FOR UPDATE",
        [d.competencia],
      )
    ).rows[0]?.id;
    exigir(mes, "Competência fechada. Exige ajuste versionado.");
    exigir(
      !(
        await c.query(
          "SELECT 1 FROM folha_itens WHERE mes_id=$1 AND (atleta_id=$2 OR nome=$3) AND NOT fora_do_total",
          [mes, v.atleta, v.nome],
        )
      ).rowCount,
      "Existe linha da mesma pessoa. Reconcilie a origem.",
    );
    const item = (
      await c.query(
        `INSERT INTO folha_itens(mes_id,grupo,linha,ordem,nome,funcao,remuneracao,componentes,desconto,antecipacao,a_pagar,atleta_id,atualizado_por) VALUES($1,$2,0,(SELECT coalesce(max(ordem),0)+1 FROM folha_itens WHERE mes_id=$1),$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
        [
          mes,
          v.atleta ? "Elenco" : "Outras despesas",
          v.nome,
          v.funcao,
          d.bruto,
          Object.fromEntries(
            [
              "salario",
              "imagem",
              "moradia",
              "alimentacao",
              "viagem",
              "premio",
              "outros",
            ].map((k) => [k, +d[k]]),
          ),
          d.desconto,
          d.adiantamento,
          d.liquido,
          v.atleta,
          u.id,
        ],
      )
    ).rows[0].id;
    const valor = +d.liquido;
    const t = await inserirTitulo(
      c,
      u,
      NovoTitulo.parse({
        tipo: "pagar",
        parceiro_id: v.parceiro,
        entidade_id: e,
        natureza_id: r.natureza_id,
        centro_custo_id: r.centro_id,
        descricao: "Folha · " + d.competencia,
        competencia: d.competencia,
        valor_total: valor,
        origem_tipo: "folha",
        origem_id: item,
        parcelas: [{ valor, vencimento: d.vencimento }],
        chave_envio: randomUUID(),
      }),
    );
    await classificarNaTransacao(
      c,
      u,
      RateioForm.parse({
        programa: r.programa,
        gasto: r.gasto,
        origem: "titulo",
        id: t.id,
        linhas: [
          {
            fonte_id: r.fonte_id,
            rubrica_id: r.id,
            tipo: "despesa",
            valor,
            evidencia: "Folha " + id,
          },
        ],
      }),
      [e],
    );
    await c.query("INSERT INTO rh_fechamentos VALUES($1,$2,$3,$4,$5,$6,$7)", [
      id,
      e,
      v.id,
      d.competencia,
      item,
      t.id,
      v.contrato_id,
    ]);
    d.titulo = t.id;
  },
};
