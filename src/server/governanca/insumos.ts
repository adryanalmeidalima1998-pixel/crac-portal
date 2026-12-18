import { passo as p, opcoes, type Modelo } from "./motor";
import { exigir, hoje } from "./base";
import { abastecimento } from "@/lib/nutricao/regras";
import { operacaoDoDia } from "../nutricao/cardapios";
import { criarRequisicao, RequisicaoEntrada } from "../compras/requisicoes";
const equipe = "nutricao,cozinha";
opcoes.insumo =
  "SELECT DISTINCT i.id,i.descricao||' · '||i.unidade nome FROM est_itens i JOIN nut_ficha_ingredientes n ON n.item_id=i.id WHERE i.ativo AND $1::uuid IS NOT NULL";
export function prever(
  n: number,
  coz: number,
  alm: number,
  emCompra: number,
  emb: number,
  prev: number,
  real: number,
  consumo: number,
  perda: number,
) {
  exigir(n > 0 && emb >= 0.001, "Informe ficha, porções e embalagem.");
  const demanda = prev > 0 && real > 0 ? Math.max(1, real / prev) : 1;
  const margem = consumo > 0 ? perda / consumo : 0;
  const r = abastecimento({
    necessidade: n * demanda * (1 + margem),
    cozinha: coz,
    almoxarifado: alm,
    emCompra,
  });
  return {
    ...r,
    embalado:
      Math.ceil(Math.round(r.comprar * 1000) / Math.round(emb * 1000)) * emb,
  };
}
export const insumos: Modelo = {
  grupo: 16,
  nome: "Previsão de insumos",
  leitura: equipe,
  rota: "/nutricao/cardapios",
  texto:
    "O cardápio publicado e as fichas determinam a unidade. O histórico usa os últimos 28 dias anteriores ao serviço. Aumentos de consumo e perdas elevam a projeção. A requisição fica em rascunho para revisão em Compras.",
  passos: [
    p(
      "",
      "estimativa",
      "Estimar necessidade",
      equipe,
      "objeto:Observação ou texto revisado|data:Primeiro dia de serviço:date|fim:Último dia do período:date:?|item:Ingrediente:insumo|embalagem:Conteúdo por embalagem na unidade do item:number",
    ),
    p(
      "estimativa",
      "rascunho",
      "Criar requisição em rascunho",
      equipe,
      "quantidade:Quantidade revisada:number|parecer:Justificativa",
    ),
  ],
  async validar({ c, e, d, u, id, acao }) {
    const op = await operacaoDoDia(u, d.data);
    const l = op.parametros;
    exigir(
      l.centro_custo_id &&
        l.local_cozinha_id &&
        l.local_almoxarifado_id &&
        (
          await c.query(
            "SELECT id FROM est_locais WHERE id=ANY($1::uuid[]) AND entidade_id=$2 AND ativo",
            [[l.local_cozinha_id, l.local_almoxarifado_id], e],
          )
        ).rowCount === 2,
      "Confirme cozinha, almoxarifado e entidade.",
    );
    const dias = (Date.parse(d.fim || d.data) - Date.parse(d.data)) / 86400000;
    exigir(
      Number.isInteger(dias) && dias >= 0 && dias <= 30,
      "Escolha um intervalo de até 31 dias.",
    );
    const itens = op.abastecimento.filter((x) => x.item_id === d.item);
    for (let j = 1; j <= dias; j++) {
      const dia = await operacaoDoDia(
        u,
        new Date(Date.parse(d.data) + 86400000 * j).toISOString().slice(0, 10),
      );
      exigir(
        dia.parametros.local_cozinha_id === l.local_cozinha_id &&
          dia.parametros.local_almoxarifado_id === l.local_almoxarifado_id,
        "Os locais variam no intervalo. Faça previsões separadas.",
      );
      itens.push(...dia.abastecimento.filter((x) => x.item_id === d.item));
    }
    const i = itens[0] && {
      ...itens[0],
      previsto: itens.reduce((n, x) => n + x.previsto, 0),
    };
    d.coberturaDias =
      itens.length +
      " dia(s) com consumo previsto no intervalo de " +
      (dias + 1);
    exigir(
      itens.every((x) => x.unidade === i.unidade),
      "Unidades incompatíveis.",
    );
    exigir(
      i && i.unidade,
      "Confirme cardápio publicado, ficha, unidade, comensais e consumo pendente.",
    );
    const h = (
      await c.query(
        `SELECT count(*) n,sum(r.porcoes_previstas) p,sum(q.porcoes_servidas) s,sum(a.consumo) consumo,sum(a.perda) perda FROM nut_producao_itens a JOIN nut_producoes q ON q.id=a.producao_id JOIN nut_refeicoes r ON r.id=q.refeicao_id JOIN nut_cardapios k ON k.id=r.cardapio_id WHERE a.item_id=$1 AND q.estornada_em IS NULL AND k.data BETWEEN $2::date-28 AND $2::date-1`,
        [d.item, d.data],
      )
    ).rows[0];
    const r = prever(
      i.previsto,
      i.cozinha,
      i.almoxarifado,
      i.em_compra,
      +d.embalagem,
      +h.p,
      +h.s,
      +h.consumo,
      +h.perda,
    );
    d.unidade = i.unidade;
    d.historico =
      h.n +
      " refeições · " +
      (h.p ?? "—") +
      " previstas / " +
      (h.s ?? "—") +
      " servidas";
    d.previsao =
      i.previsto +
      " da ficha · " +
      r.necessidade +
      " ajustado · " +
      i.cozinha +
      " na cozinha · " +
      r.transferir +
      " transferir · " +
      i.em_compra +
      " em compra";
    d.sugestao = r.embalado.toFixed(3) + " " + i.unidade;
    d.cobertura = +h.n
      ? "Histórico observado"
      : "Sem histórico. Confirme o consumo.";
    if (acao === "rascunho") {
      exigir(
        d.data >= hoje() &&
          r.comprar > 0 &&
          +d.quantidade > 0 &&
          +d.quantidade <= r.embalado + 0.0001,
        "Revise saldo e quantidade antes de solicitar.",
      );
      d.requisicao = await criarRequisicao(
        u,
        RequisicaoEntrada.parse({
          entidade_id: e,
          area_id: l.centro_custo_id,
          data_necessidade: d.data,
          prioridade: "normal",
          justificativa:
            "Cardápio " +
            d.data +
            (d.fim ? " a " + d.fim : "") +
            " · " +
            d.parecer,
          itens: [
            {
              item_id: d.item,
              descricao: i.descricao,
              unidade: i.unidade,
              quantidade: +d.quantidade,
              valor_unitario_estimado: i.custo_referencia,
              centro_custo_id: l.centro_custo_id,
              justificativa: null,
              data_necessidade: null,
              usar_estoque: false,
              local_atendimento_id: null,
            },
          ],
          chave_envio: id,
        }),
        false,
      );
      await c.query(
        "INSERT INTO nut_requisicoes(data,requisicao_id,criado_por) VALUES($1,$2,$3) ON CONFLICT DO NOTHING",
        [d.data, d.requisicao, u.id],
      );
    }
  },
};
