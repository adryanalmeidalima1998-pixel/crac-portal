import { randomUUID } from "node:crypto";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { query, transaction, encerrarPool } from "@/server/db";
import type { Usuario } from "@/server/auth";
import { inserirMovimento, saldosPorLocal, transferir } from "@/server/estoque";
import * as alm from "@/server/almoxarifado";
import { painelCompras, mapasDeCotacao } from "@/server/compras/gestao";
const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;
const row = async (sql: string, p: unknown[] = []) => (await query(sql, p))[0];
describe.skipIf(!url)("Compras e almoxarifado no banco", () => {
  let u: Usuario,
    pres: Usuario,
    pessoa: string,
    ent: string,
    item: string,
    local: string,
    roup: string,
    centro: string,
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
    await query("INSERT INTO usuario_entidades VALUES($1,$2)",[pres.id,ent]);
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
    centro = (await row("INSERT INTO centros_custo (nome) VALUES ($1) RETURNING id", ["Compras " + tag])).id;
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
    const saldos = async () => (await saldosPorLocal(u, { q: "TEST" + tag.toUpperCase() }))
      .map((s) => [s.local_id, s.fisico]);
    expect(await saldos()).toEqual(expect.arrayContaining([[local, 6], [roup, 4]]));
    expect((await alm.painelEstoque(u)).itens.find((i) => i.id === item)?.valor).toBe(200);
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
    expect(await saldos()).toEqual(expect.arrayContaining([[local, 6], [roup, 3]]));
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
  it("aplica a política de custo nas entradas e compara cotações do pedido", async () => {
    await transaction((c) => inserirMovimento(c, u, {
      item_id: item, local_id: local, tipo: "entrada", quantidade: 9,
      custo_unitario: 30, data_movimento: data, origem_tipo: "saldo_inicial",
      chave_envio: randomUUID(),
    }));
    const estoque = (await alm.painelEstoque(u)).itens.find((i) => i.id === item);
    expect(estoque).toMatchObject({ fisico: 18, custo: 25, valor: 450 });
    const fornecedor = async (nome: string) => (await row(
      "INSERT INTO parceiros (nome, tipo_pessoa) VALUES ($1, 'PJ') RETURNING id", [nome + " " + tag],
    )).id;
    const rapido = await fornecedor("Entrega rápida");
    const barato = await fornecedor("Menor preço");
    const pedido = (await row(
      `INSERT INTO cmp_pedidos (numero, entidade_id, fornecedor_id, origem, status, data_pedido, condicao_pagamento,
          total, cotacao_justificativa, criado_por, aprovador_id, chave_envio)
       VALUES ($1,$2,$3,'direto','aprovado',$4,'30 dias',120,'Prazo menor',$5,$6,$7) RETURNING id`,
      ["PC-" + tag, ent, rapido, data, u.id, pres.id, randomUUID()],
    )).id;
    const linha = (await row(
      `INSERT INTO cmp_pedido_itens (pedido_id, ordem, descricao, unidade, quantidade, valor_unitario, valor_bruto, valor_liquido, valor_total)
       VALUES ($1,1,'Camisas','un',6,20,120,120,120) RETURNING id`, [pedido],
    )).id;
    await query("INSERT INTO cmp_pedido_rateios (pedido_item_id, centro_custo_id, percentual, valor) VALUES ($1,$2,100,120)", [linha, centro]);
    await query(
      `INSERT INTO cmp_cotacoes (pedido_id, fornecedor_id, valor_total, prazo_entrega_dias, condicao_pagamento, escolhida)
       VALUES ($1,$2,120,2,'30 dias',true), ($1,$3,100,7,'À vista',false)`, [pedido, rapido, barato],
    );
    const [m] = await mapasDeCotacao(u, { pedido });
    expect(m).toMatchObject({
      comprador: "admin", aprovador: "presidencia", cotacao_justificativa: "Prazo menor",
      mapa: { menor: 100, escolhida: { fornecedor_id: rapido, menor_prazo: true }, acima_do_menor: 20 },
    });
    expect((await painelCompras(u, "2027-01")).gasto).toContainEqual(
      expect.objectContaining({ centro_custo_id: centro, valor: 120 }),
    );
  });
});
