import { randomUUID } from "node:crypto";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { query, transaction, encerrarPool } from "@/server/db";
import type { Usuario } from "@/server/auth";
import { gravarRH } from "@/server/rh";
import { gravarPauta } from "@/server/pautas";
import { gravarVenda } from "@/server/vendas";
import { inserirMovimento, transferir } from "@/server/estoque";
import * as alm from "@/server/almoxarifado";
import { painelCompras, mapasDeCotacao } from "@/server/compras/gestao";
import { permite } from "@/lib/permissoes";
const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;
const f = (values: Record<string, string>) => {
  const form = new FormData();
  for (const [k, v] of Object.entries(values)) form.set(k, v);
  return form;
};
const row = async (sql: string, p: unknown[] = []) => (await query(sql, p))[0];
describe.skipIf(!url)("Operação integrada das etapas 13 a 16", () => {
  let u: Usuario,
    pres: Usuario,
    pessoa: string,
    ent: string,
    item: string,
    local: string,
    roup: string,
    centro: string,
    natureza: string,
    atleta: number;
  const tag = randomUUID().slice(0, 8),
    data = "2027-01-12";
  beforeAll(async () => {
    if (!["localhost", "127.0.0.1"].includes(new URL(url!).hostname))
      throw Error("Use banco local descartável.");
    const usuario = async (perfil: string) =>
      (await row(
        "INSERT INTO usuarios(email,nome,perfil,senha_hash) VALUES($1,$2,$2,'test') RETURNING *",
        [perfil + tag + "@teste.local", perfil],
      )) as Usuario;
    u = await usuario("admin");
    pres = await usuario("presidencia");
    ent = (await row("SELECT id FROM entidades WHERE nome_curto='CRAC'")).id;
    pessoa = (
      await row(
        "INSERT INTO parceiros(nome,tipo_pessoa) VALUES($1,'PF') RETURNING id",
        ["Pessoa " + tag],
      )
    ).id;
    atleta = (
      await row(
        "INSERT INTO squad(nome,parceiro_id) VALUES($1,$2) RETURNING id",
        ["Atleta " + tag, pessoa],
      )
    ).id;
    local = (await row("SELECT id FROM est_locais WHERE nome='Almoxarifado'"))
      .id;
    roup = (
      await row(
        "INSERT INTO est_locais(nome,entidade_id) VALUES($1,$2) RETURNING id",
        ["Rouparia " + tag, ent],
      )
    ).id;
    centro = (await row("SELECT id FROM centros_custo WHERE ativo LIMIT 1")).id;
    natureza = (
      await row(
        "INSERT INTO categorias(nome,tipo) VALUES($1,'receita') RETURNING id",
        ["Venda " + tag],
      )
    ).id;
    item = (
      await row(
        "INSERT INTO est_itens(codigo,descricao,unidade,estoque_minimo,uso) VALUES($1,'Camisa','un',12,'emprestimo') RETURNING id",
        ["TEST" + tag.toUpperCase()],
      )
    ).id;
    await transaction((c) =>
      inserirMovimento(c, u, {
        item_id: item,
        local_id: local,
        tipo: "entrada",
        quantidade: 10,
        custo_unitario: 20,
        data_movimento: data,
        origem_tipo: "saldo_inicial",
        chave_envio: randomUUID(),
      }),
    );
  });
  afterAll(encerrarPool);
  it("transfere, ajusta a diferença com autorização, entrega e devolve kit", async () => {
    await painelCompras(u);
    await mapasDeCotacao(u);
    await transferir(u, {
      de_local_id: local,
      para_local_id: roup,
      item_id: item,
      quantidade: 4,
      data_movimento: data,
      chave_envio: randomUUID(),
      observacao: null,
      lote: null,
    });
    const inv = await alm.abrirInventario(u, {
      local_id: roup,
      chave_envio: randomUUID(),
      incluir_zerados: false,
      observacao: null,
    });
    await alm.registrarContagem(u, {
      inventario_id: inv.id,
      linhas: [
        { item_id: item, quantidade: 3, justificativa: "Uma peça extraviada" },
      ],
    });
    await alm.enviarContagem(u, inv.id);
    await expect(
      alm.decidirInventario(u, inv.id, "autorizar", null),
    ).rejects.toThrow();
    await alm.decidirInventario(pres, inv.id, "autorizar", null);
    await alm.entregarKit(
      u,
      alm.EntregaKit.parse({
        atleta_id: atleta,
        local_id: roup,
        data_entrega: data,
        itens: [{ item_id: item, quantidade: 1 }],
        chave_envio: randomUUID(),
      }),
    );
    const h = (await alm.historicoKits(u, { atleta }))[0];
    expect(h.pendente).toBe(1);
    await alm.devolverKit(
      u,
      alm.DevolucaoKit.parse({
        entrega_item_id: h.entrega_item_id,
        quantidade: 1,
        condicao: "boa",
        local_id: roup,
        data_devolucao: data,
        chave_envio: randomUUID(),
      }),
    );
    expect((await alm.historicoKits(u, { atleta }))[0].pendente).toBe(0);
    const p = await alm.painelEstoque(u);
    expect(p.abaixo.find((i) => i.id === item)).toMatchObject({
      fisico: 9,
      valor: 180,
      sugestao: 15,
    });
    expect(
      (await alm.trilhaEstoque(u)).some(
        (e) => e.acao === "estoque.inventario_autorizar",
      ),
    ).toBe(true);
  });
  it("preserva os períodos na troca de quarto e bloqueia excesso de lotação", async () => {
    const im = (
      await row(
        "INSERT INTO pat_imoveis(codigo,entidade_id,nome,categoria,tipo_vinculo,chave_envio) VALUES($1,$2,'Unidade','alojamento','proprio',$3) RETURNING id",
        ["IM" + tag, ent, randomUUID()],
      )
    ).id;
    const quarto = async (nome: string) => {
      await gravarRH(u, "quarto", f({ imovel: im, nome, capacidade: "1" }));
      return (
        await row("SELECT id FROM rh_quartos WHERE imovel=$1 AND nome=$2", [
          im,
          nome,
        ])
      ).id;
    };
    const a = await quarto("A"),
      b = await quarto("B");
    await gravarRH(u, "ocupar", f({ pessoa, quarto: a, inicio: data }));
    await gravarRH(u, "ocupar", f({ pessoa, quarto: b, inicio: "2027-01-15" }));
    const outro = (
      await row(
        "INSERT INTO parceiros(nome,tipo_pessoa) VALUES('Pessoa dois','PF') RETURNING id",
      )
    ).id;
    await gravarRH(
      u,
      "vinculo",
      f({
        pessoa: outro,
        setor: "Logística",
        funcao: "Motorista",
        inicio: data,
      }),
    );
    await expect(
      gravarRH(u, "ocupar", f({ pessoa: outro, quarto: b, inicio: data })),
    ).rejects.toThrow("Capacidade");
    expect(
      (
        await row(
          "SELECT saida::text FROM rh_ocupacoes WHERE pessoa=$1 AND quarto=$2",
          [pessoa, a],
        )
      ).saida,
    ).toBe("2027-01-15");
    expect(permite("cozinha", "rh.operacao", "movimentar")).toBe(false);
    expect(permite("alojamento", "rh.operacao", "cadastrar")).toBe(false);
  });
  it("acompanha uma pauta de jogo até o comprovante no CRM", async () => {
    const jogo = (
      await row(
        "INSERT INTO fut_jogos(equipe_id,data,adversario,chave_envio) SELECT id,$1,'Visitante',$2 FROM fut_equipes LIMIT 1 RETURNING id",
        [data, randomUUID()],
      )
    ).id;
    const op = (
      await row(
        "INSERT INTO com_oportunidades(numero,entidade_id,parceiro_id,temporada,chave_dedup) VALUES($1,$2,$3,2027,$1) RETURNING id",
        [tag, ent, pessoa],
      )
    ).id;
    const cp = (
      await row(
        "INSERT INTO com_contrapartidas(oportunidade_id,descricao) VALUES($1,'Divulgação') RETURNING id",
        [op],
      )
    ).id;
    await gravarPauta(
      u,
      "criar",
      f({
        titulo: tag,
        canal: "CRAC TV",
        responsavel: u.id,
        dia: data,
        jogo,
        contrapartida: cp,
        entidade: ent,
      }),
    );
    const p = (
      await row("SELECT id FROM com_pautas WHERE contrapartida=$1", [cp])
    ).id;
    for (const fase of ["pauta", "produção", "revisão", "programação"])
      await gravarPauta(
        u,
        "avancar",
        f({ id: p, fase, evidencia: "https://example.org/publicacao" }),
      );
    expect(
      await row("SELECT status,evidencia FROM com_contrapartidas WHERE id=$1", [
        cp,
      ]),
    ).toEqual({
      status: "entregue",
      evidencia: "https://example.org/publicacao",
    });
    expect(permite("comunicacao", "com.crm", "ver")).toBe(false);
  });
  it("renova o sócio, respeita capacidade e estorna a venda da loja", async () => {
    const op = (acao: string, values: Record<string, string>) =>
      gravarVenda(u, acao, f({ entidade: ent, ...values }));
    const venda = (tipo: string, oferta: string, chave = randomUUID()) =>
      op("vender", {
        tipo,
        oferta,
        chave,
        parceiro: pessoa,
        natureza,
        centro,
        quantidade: "1",
        inicio: data,
        vencimento: data,
        fonte: "Portal CRAC",
      });
    await op("plano", { nome: tag, meses: "1", preco: "50" });
    const plano = (await row("SELECT id FROM com_planos WHERE nome=$1", [tag]))
      .id;
    await venda("socio", plano);
    await venda("socio", plano);
    expect(
      (
        await query(
          "SELECT inicio::text FROM com_vendas WHERE plano=$1 ORDER BY inicio",
          [plano],
        )
      ).map((r) => r.inicio),
    ).toEqual([data, "2027-02-12"]);
    await op("evento", { nome: tag, dia: data });
    const evento = (
      await row("SELECT id FROM com_eventos WHERE nome=$1", [tag])
    ).id;
    await op("setor", {
      evento,
      nome: "Arquibancada",
      capacidade: "1",
      preco: "10",
    });
    const setor = (
      await row("SELECT id FROM com_setores WHERE evento=$1", [evento])
    ).id;
    const chave = randomUUID();
    await venda("bilheteria", setor, chave);
    await venda("bilheteria", setor, chave);
    await expect(venda("bilheteria", setor)).rejects.toThrow("Capacidade");
    await op("cancelar", { venda: chave, motivo: "Cancelamento de teste" });
    await venda("bilheteria", setor);
    await op("produto", { item, local, preco: "30", licenciado: "on" });
    const produto = (
      await row("SELECT id FROM com_produtos WHERE item=$1", [item])
    ).id;
    const pedido = randomUUID();
    await venda("loja", produto, pedido);
    expect(
      await row(
        "SELECT t.origem_tipo,t.valor_total::float,m.tipo FROM com_vendas v JOIN fin_titulos t ON t.id=v.titulo JOIN est_movimentos m ON m.id=v.movimento WHERE v.id=$1",
        [pedido],
      ),
    ).toEqual({ origem_tipo: "loja", valor_total: 30, tipo: "saida" });
    await op("cancelar", { venda: pedido, motivo: "Devolução da camisa" });
    expect(
      (
        await row(
          "SELECT count(*)::int n FROM est_movimentos m JOIN com_vendas v ON v.movimento=m.estorno_de JOIN fin_titulos t ON t.id=v.titulo WHERE v.id=$1 AND t.cancelado_em IS NOT NULL",
          [pedido],
        )
      ).n,
    ).toBe(1);
  });
});
