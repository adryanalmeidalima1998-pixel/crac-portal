import "server-only";
import { z } from "zod";
import type { PoolClient } from "pg";
import type { Usuario } from "../auth";
import { transaction } from "../db";
import { equipe, producao, Restricao } from "./semana";
import { saldos, historico, hoje, ErroNutricao, chaveDerivada } from "./comum";
import { emCompraDoDia } from "./cardapios";
import { rascunhoNaTransacao, RequisicaoEntrada } from "../compras/requisicoes";
import {
  prever,
  sugestoes,
  type Dia,
  type Item,
} from "@/lib/nutricao/previsao";
import type { Semana, Prato } from "@/lib/nutricao/semana";
import { data } from "@/lib/format";
export const intervalo = z.object({
  inicio: z.iso.date().refine((x) => x >= hoje() && x <= "2099-12-31"),
  duracao: z.coerce.number().int().min(1).max(7),
});
const opcoes = z.object({
  pessoas: z.array(z.number().int().min(0).max(5000)).length(5),
  ausentes: z.array(z.number().int().positive()).max(150),
  ajustes: z.record(
    z
      .string()
      .regex(/^[a-zA-ZÀ-ÿ ()]+$/)
      .max(60),
    z.object({
      item: z.union([z.uuid(), z.literal("")]).optional(),
      porcao: z.number().positive().max(5000).optional(),
      fator: z.number().positive().max(100).optional(),
    }),
  ),
});
const pedido = intervalo.safeExtend({
  opcoes,
  versao: z.string(),
  chave: z.uuid(),
  faltas: z
    .array(z.object({ id: z.uuid(), q: z.number().positive() }))
    .min(1)
    .max(200),
});
type Periodo = z.infer<typeof intervalo>;
async function carregar(c: PoolClient, u: Usuario, p: Periodo) {
  if (!producao(u))
    throw new Restricao("Sem permissão para planejar a produção.");
  const q = await equipe(c, u);
  const equipePro = (
    await c.query<{ entidade_id: string }>(
      "SELECT entidade_id FROM fut_equipes WHERE id=$1",
      [q],
    )
  ).rows[0].entidade_id;
  const ref = (
    await c.query<{ id: string; d: Semana }>(
      "SELECT id::text,detalhes-'digest' d FROM nut_historico WHERE acao='semana_pro' AND alvo_id=$1 ORDER BY id DESC LIMIT 1",
      [q],
    )
  ).rows[0];
  if (!ref)
    throw new ErroNutricao("Ainda não há uma semana publicada para o elenco.");
  const dias: Dia[] = Array.from({ length: p.duracao }, (_, i) => {
    const d = new Date(Date.parse(p.inicio + "T12:00:00Z") + i * 86400000);
    return {
      data: d.toISOString().slice(0, 10),
      menu: ref.d.dias[(d.getUTCDay() + 6) % 7],
      planos: [],
    };
  });
  const fim = dias[dias.length - 1].data;
  const elenco = (
    await c.query<{
      id: number;
      nome: string;
      inicio: string;
      fim: string | null;
      pratos: Prato[] | null;
    }>(
      `
 SELECT s.id,s.nome,p.inicio::text,p.fim::text,h.detalhes->'refeicoes' pratos
 FROM squad s JOIN fut_vinculos v ON v.atleta_id=s.id AND v.equipe_id=$1 AND v.fim IS NULL
 LEFT JOIN nut_planos p ON p.atleta_id=s.id AND p.status='ativo'
 LEFT JOIN nut_historico h ON h.acao='porcoes_pro' AND h.alvo_id=p.id::text
 WHERE coalesce(s.ativo,true) ORDER BY s.nome`,
      [q],
    )
  ).rows;
  for (const d of dias)
    for (const a of elenco) {
      if (a.pratos && a.inicio <= d.data && (!a.fim || a.fim >= d.data))
        d.planos.push({ id: a.id, nome: a.nome, pratos: a.pratos });
    }
  const locais = (
    await c.query<{ coz: string; alm: string; centro: string | null }>(
      `SELECT l.id coz,a.id alm,cc.id centro FROM nut_parametros p
 JOIN est_locais l ON l.id=p.local_cozinha_id AND l.ativo AND l.entidade_id=$1
 JOIN est_locais a ON a.id=p.local_almoxarifado_id AND a.ativo AND a.entidade_id=$1 AND a.id<>l.id
 LEFT JOIN centros_custo cc ON cc.id=p.centro_custo_id AND cc.ativo WHERE p.id`,
      [equipePro],
    )
  ).rows[0];
  const itens = (
    await c.query<Pick<Item, "id" | "codigo" | "descricao" | "unidade">>(
      "SELECT id,codigo,descricao,unidade FROM est_itens WHERE ativo AND uso='consumo' ORDER BY descricao",
    )
  ).rows;
  const s = await saldos(
    itens.map((i) => i.id),
    locais ? [locais.coz, locais.alm] : [],
    fim,
    c,
  );
  const emCompra = await emCompraDoDia(p.inicio, fim, equipePro, c);
  const catalogo: Item[] = itens.map((i) => ({
    ...i,
    cozinha: Math.max(0, s.get(i.id + ":" + locais?.coz)?.disponivel ?? 0),
    almox: Math.max(0, s.get(i.id + ":" + locais?.alm)?.disponivel ?? 0),
    pedido: emCompra.get(i.id) ?? 0,
  }));
  const ajustes = opcoes.shape.ajustes.safeParse(
    (
      await c.query(
        "SELECT detalhes FROM nut_historico WHERE alvo_tipo='parametros' AND alvo_id=$1 AND acao='referencias_cozinha' ORDER BY id DESC LIMIT 1",
        [q],
      )
    ).rows[0]?.detalhes,
  );
  return {
    q,
    entidade: equipePro,
    centro: locais?.centro,
    locais: !!locais,
    dias,
    versao: ref.id,
    fim,
    pessoas: elenco.length,
    catalogo,
    ajustes: ajustes.success ? ajustes.data : {},
  };
}
export function previsao(u: Usuario, p: Periodo) {
  return transaction((c) => carregar(c, u, intervalo.parse(p)));
}
export async function salvarReferencias(u: Usuario, valor: unknown) {
  if (!["admin", "nutricao"].includes(u.perfil))
    throw new Restricao(
      "Somente Nutrição ou Administração podem definir referências.",
    );
  const ajustes = opcoes.shape.ajustes.parse(valor);
  await transaction(async (c) => {
    const q = await equipe(c, u);
    await historico(c, u, "parametros", q, "referencias_cozinha", ajustes);
  });
}
export async function solicitarPrevisao(u: Usuario, entrada: unknown) {
  const p = pedido.parse(entrada);
  return transaction(async (c) => {
    await c.query("SELECT pg_advisory_xact_lock(hashtext('nut_previsao'))");
    const d = await carregar(c, u, p);
    if (!d.centro || d.versao !== p.versao)
      throw new ErroNutricao("Confira o cardápio e a configuração da cozinha.");
    const chave = chaveDerivada(p.chave, "previsao", u.id);
    const anterior = (
      await c.query(
        "SELECT id FROM cmp_requisicoes WHERE chave_envio=$1 AND solicitante_id=$2 AND entidade_id=$3",
        [chave, u.id, d.entidade],
      )
    ).rows[0];
    if (anterior) return anterior.id as string;
    const calculo = prever(d.dias, p.opcoes);
    const { compras } = sugestoes(calculo.linhas, d.catalogo, p.opcoes);
    const faltas = compras.filter((x) => x.comprar > 0);
    if (
      !faltas.length ||
      faltas.length !== p.faltas.length ||
      faltas.some(
        (f, i) => p.faltas[i]?.id !== f.item.id || p.faltas[i]?.q !== f.comprar,
      )
    )
      throw new ErroNutricao(
        "As faltas mudaram. Atualize a previsão antes de solicitar.",
      );
    const precos = new Map(
      (
        await c.query<{ id: string; preco: number | null }>(
          "SELECT id, custo_referencia::float preco FROM est_itens WHERE id=ANY($1::uuid[])",
          [faltas.map((f) => f.item.id)],
        )
      ).rows.map((i) => [i.id, i.preco]),
    );
    const periodo = data(p.inicio) + " a " + data(d.fim);
    const id = await rascunhoNaTransacao(
      c,
      u,
      RequisicaoEntrada.parse({
        chave_envio: chave,
        entidade_id: d.entidade,
        area_id: d.centro,
        data_necessidade: p.inicio,
        prioridade: "normal",
        destino: "Cozinha e refeitório",
        vinculo: "Cardápio do profissional · " + periodo,
        justificativa:
          "Previsão para " +
          periodo +
          " · " +
          calculo.refeicoes +
          " refeições. Somente itens vinculados com falta após conferir saldos e requisições. Revisar demais ingredientes e rendimentos antes de enviar.",
        itens: faltas.map((f) => ({
          item_id: f.item.id,
          descricao: f.item.descricao,
          quantidade: f.comprar,
          valor_unitario_estimado: precos.get(f.item.id) ?? null,
          unidade: f.item.unidade,
          centro_custo_id: d.centro,
          justificativa:
            "Previsão " +
            f.necessidade +
            " " +
            f.item.unidade +
            " · cozinha " +
            f.item.cozinha +
            " · transferir " +
            f.transferir +
            " · em requisição " +
            f.em_compra,
        })),
      }),
    );
    await c.query(
      "INSERT INTO nut_requisicoes(data,requisicao_id,criado_por) VALUES($1,$2,$3)",
      [p.inicio, id, u.id],
    );
    await historico(c, u, "abastecimento", id, "previsao_periodo", {
      inicio: p.inicio,
      fim: d.fim,
      semana: p.versao,
      pessoas: p.opcoes.pessoas,
      individuais: calculo.especiais,
      ajustes: p.opcoes.ajustes,
      itens: p.faltas,
    });
    return id;
  });
}
