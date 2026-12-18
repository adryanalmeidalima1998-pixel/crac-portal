import {delegadoTeste} from "./compra-fixture";
import * as fix from "./compra-fixture"
/**
 * Etapa 4 com banco real (TEST_DATABASE_URL): recebimento parcial do pedido com a mesma nota,
 * título único por documento fiscal, baixa com saldo travado, baixas concorrentes e estornos.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const URL = process.env.TEST_DATABASE_URL;
if (URL) process.env.DATABASE_URL = URL;

type U = { id: string; email: string; nome: string; perfil: "presidencia" | "administrativo" | "executivo" | "compras" | "almoxarifado" | "financeiro"; trocar_senha: boolean };

describe.skipIf(!URL)("entrada, baixa e financeiro no banco", () => {
  let db: typeof import("@/server/db");
  let pd: typeof import("@/server/compras/pedidos");
  let rc: typeof import("@/server/compras/recebimentos");
  let est: typeof import("@/server/estoque");
  const u: Record<string, U> = {};
  let ent: string, cc: string, local: string, forn: string, natureza: string, cone: string, soro: string, suf: string;

  beforeAll(async () => {
    if (/neon\.tech|vercel/.test(URL!)) throw new Error("TEST_DATABASE_URL parece produção.");
    db = await import("@/server/db");
    pd = await import("@/server/compras/pedidos");
    rc = await import("@/server/compras/recebimentos");
    est = await import("@/server/estoque");
    suf = randomUUID().slice(0, 6).toUpperCase();
    ent = (await db.one<{ id: string }>("SELECT id FROM entidades WHERE nome_curto = 'CRAC'"))!.id;
    const mk = async (perfil: U["perfil"], nome: string) => {
      const r = await db.one<{ id: string }>("INSERT INTO usuarios (email, nome, senha_hash, perfil, trocar_senha) VALUES ($1,$2,'x',$3,false) RETURNING id",
        [`${nome.toLowerCase().replace(/ /g, "-")}-${suf.toLowerCase()}@t.local`, nome, perfil]);
      await db.query("INSERT INTO usuario_entidades VALUES ($1, $2)", [r!.id, ent]);
      return { id: r!.id, email: "", nome, perfil, trocar_senha: false } as U;
    };
    u.comp = await mk("compras", "Comprador");
    u.delegado = await delegadoTeste(await mk("administrativo", "Delegado de compras"));
    u.almox = await mk("almoxarifado", "Almoxarife");
    u.pres = await mk("presidencia", "Presidente");
    u.fin = await mk("financeiro", "Financeiro");
    cc = (await db.one<{ id: string }>("SELECT id FROM centros_custo WHERE codigo = 'FUT'"))!.id;
    local = (await db.one<{ id: string }>("SELECT id FROM est_locais WHERE nome = 'Almoxarifado'"))!.id;
    forn = (await db.one<{ id: string }>("INSERT INTO parceiros (tipo_pessoa, nome, documento, papeis) VALUES ('PJ', $1, $2, '{fornecedor}') RETURNING id",
      [`Esporte Total ${suf}`, String(Math.floor(Math.random() * 1e14)).padStart(14, "0")]))!.id;
    natureza = (await db.one<{ id: string }>("INSERT INTO categorias (nome, tipo) VALUES ($1, 'despesa') RETURNING id", [`Material esportivo ${suf}`]))!.id;
    await db.query("UPDATE cmp_parametros SET cotacoes_minimas = 3, cotacao_a_partir_de = 1000, pedido_direto_permitido = true, pedido_direto_limite = 2000, natureza_padrao_id = $1 WHERE id", [natureza]);
    cone = await est.criarItem(u.almox, { codigo: `CONE-${suf}`, descricao: "Cone de treino 23 cm", unidade: "un", categoria: "Material esportivo", estoque_minimo: 10, custo_referencia: 9 });
    soro = await est.criarItem(u.almox, { codigo: `SORO-${suf}`, descricao: "Soro fisiológico 500 ml", unidade: "fr", categoria: "DM", estoque_minimo: 0, custo_referencia: 6, controla_lote: true, controla_validade: true });
  });
  afterAll(async () => { await db?.encerrarPool(); });

  const pedidoAprovado = async (itens: object[], extra: object = {}) => {
    const id = await fix.minuta(u.comp,u.delegado,pd.PedidoEntrada.parse({
      entidade_id: ent, fornecedor_id: forn, condicao_pagamento: "30/60/90", frete: 0, desconto_geral: 0, cotacoes: [], chave_envio: randomUUID(),
      justificativa_direto: "Reposição de material de treino", itens, ...extra,
    }));
    await pd.aprovarPedido(u.delegado, id, null, randomUUID());
    await fix.enviar(id,u.comp);
    return id;
  };
  const linha = (item: string | null, q: number, vu: number, descricao = "Cone de treino 23 cm", unidade = "un") =>
    ({ item_id: item, descricao, unidade, quantidade: q, valor_unitario: vu, desconto: 0, rateio: [{ centro_custo_id: cc, percentual: 100 }] });
  const nota = (numero: string, valor: number, extra: object = {}) => ({ tipo: "recibo",municipio:"Catalão", numero, serie: "1", data_emissao: fix.hoje(), valor_total: valor, ...extra });
  const receber = (pedido: string, pedidoItem: string, q: number, doc: object, extra: object = {}) => rc.registrarRecebimento(u.almox, rc.RecebimentoEntrada.parse({
    pedido_id: pedido, data_recebimento: fix.hoje(), documento: doc, chave_envio: randomUUID(),
    itens: [{ pedido_item_id: pedidoItem, quantidade: q, local_id: local }], ...extra,
  }));
  const saldo = async (item: string) => (await est.listarItens({ q: item === cone ? `CONE-${suf}` : `SORO-${suf}` })).find((i) => i.id === item)!;
  const itemDo = async (pedido: string) => (await db.one<{ id: string }>("SELECT id FROM cmp_pedido_itens WHERE pedido_id = $1 ORDER BY ordem LIMIT 1", [pedido]))!.id;
  const titulosDaNota = async (numero: string) => db.query<{ numero: string; valor: string; parcelas: string; cancelado: boolean }>(
    `SELECT t.numero, t.valor_total::text valor, (SELECT string_agg(p.valor::text || '@' || to_char(p.vencimento, 'YYYY-MM-DD'), ',' ORDER BY p.numero) FROM fin_parcelas p WHERE p.titulo_id = t.id) parcelas,
            t.cancelado_em IS NOT NULL cancelado
     FROM fin_titulos t JOIN fin_documentos_fiscais d ON d.id::text = t.origem_id AND t.origem_tipo = 'documento_fiscal'
     WHERE d.fornecedor_id = $1 AND d.numero = $2`, [forn, numero]);

  let pedido: string, pi: string, baixa15: string;
  const NF = String(100000 + Math.floor(Math.random() * 800000));

  it("pedido de 100 em duas entregas (60 e 40) com a mesma nota: recebido e um único conjunto de títulos", async () => {
    pedido = await pedidoAprovado([linha(cone, 100, 9)]);
    pi = await itemDo(pedido);
    const parcelas = [{ vencimento: "2026-12-31", valor: 300 }, { vencimento: "2027-01-30", valor: 300 }, { vencimento: "2027-03-01", valor: 300 }];
    const r1 = await receber(pedido, pi, 60, nota(NF, 900), { parcelas });
    expect(r1).toMatchObject({ numero: expect.stringMatching(/^RE-2026-\d{4}$/), titulo: null, titulo_situacao: "pendente", repetido: false });
    let p = (await pd.obterPedido(u.almox, pedido))!;
    expect([p.status_recebimento, p.itens[0].qtd_recebida]).toEqual(["parcial", 60]);
    expect((await saldo(cone)).fisico).toBe(60);

    // Segunda entrega: a mesma nota digitada com zeros à esquerda e série "01". Não gera outro título.
    const r2 = await receber(pedido, pi, 40, nota(`000${NF}`, 900, { serie: "01" }));
    expect(r2).toMatchObject({ titulo: null, titulo_situacao: "pendente" });
    p = (await pd.obterPedido(u.almox, pedido))!;
    expect([p.status_recebimento, p.itens[0].qtd_recebida]).toEqual(["recebido", 100]);
    expect((await saldo(cone)).fisico).toBe(100);
    await fix.revisar(r1.id,u.fin)
    const titulos = await titulosDaNota(NF);
    expect(titulos).toEqual([{ numero: expect.stringMatching(/^CP-/), valor:"900.00",parcelas:"900.00@"+new Date(Date.parse(fix.hoje())+15*86400000).toISOString().slice(0,10), cancelado: false }]);
    const recs = await rc.recebimentosDoPedido(pedido);
    expect(new Set(recs.map((r) => r.documento_id)).size).toBe(1);
    expect(recs.map((r) => r.itens[0].quantidade)).toEqual([60, 40]);
    // A tela do pedido mostra pedida, recebida e saldo por item.
    expect((await rc.itensDoPedidoParaReceber(pedido)).map((i) => [i.quantidade, i.qtd_recebida, i.saldo])).toEqual([[100, 100, 0]]);
  });

  it("baixa de 15 deixa 85; duas baixas simultâneas que somadas excedem o saldo: só uma passa", async () => {
    const hoje = new Date().toISOString().slice(0, 10);
    const baixa = (q: number, extra: object = {}) => est.darBaixa(u.almox, est.Baixa.parse({
      item_id: cone, local_id: local, quantidade: q, motivo: "consumo", destino_tipo: "setor", destino_centro_custo_id: cc, data_movimento: hoje, chave_envio: randomUUID(), ...extra,
    }));
    expect((await saldo(cone)).disponivel).toBe(100);
    const b = await baixa(15);
    baixa15 = b.id;
    expect((await saldo(cone)).disponivel).toBe(85);
    const res = await Promise.allSettled([baixa(50), baixa(50)]);
    expect(res.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(String((res.find((r) => r.status === "rejected") as PromiseRejectedResult).reason.message)).toMatch(/Saldo disponível insuficiente: há 35/);
    expect((await saldo(cone)).disponivel).toBe(35);
    await expect(baixa(36)).rejects.toThrow(/insuficiente/);
    // Vínculo da saída: setor, dispensação e requisição.
    const mov = (await est.obterMovimento(u.almox, baixa15))!;
    expect(mov).toMatchObject({ tipo: "saida", origem_tipo: "baixa", motivo: "consumo", destino_tipo: "setor", destino_centro: expect.any(String) });
    await expect(baixa(1, { destino_tipo: "dispensacao", destino_descricao: "" })).rejects.toThrow(/para quem/);
    const d = await baixa(1, { motivo: "dispensacao", destino_tipo: "dispensacao", destino_descricao: "Atleta camisa 9" });
    expect((await est.obterMovimento(u.almox, d.id))!.destino_descricao).toBe("Atleta camisa 9");
    // Financeiro não dá baixa.
    await expect(est.darBaixa(u.fin, est.Baixa.parse({ item_id: cone, local_id: local, quantidade: 1, motivo: "consumo", destino_tipo: "setor", destino_centro_custo_id: cc, data_movimento: hoje, chave_envio: randomUUID() }))).rejects.toThrow(/perfil/);
  });

  it("não recebe além do pedido, não duplica o mesmo envio e confere a identidade da nota", async () => {
    await expect(receber(pedido, pi, 1, nota(NF, 900))).rejects.toThrow(/Falta receber 0/);
    const p2 = await pedidoAprovado([linha(cone, 10, 9)]);
    const i2 = await itemDo(p2);
    const chave = randomUUID();
    const d = rc.RecebimentoEntrada.parse({ pedido_id: p2, data_recebimento: fix.hoje(), documento: nota(`${NF}9`, 36), chave_envio: chave, itens: [{ pedido_item_id: i2, quantidade: 4, local_id: local }] });
    const a = await rc.registrarRecebimento(u.almox, d);
    expect(await rc.registrarRecebimento(u.almox, d)).toMatchObject({ id: a.id, repetido: true });
    expect((await pd.obterPedido(u.almox, p2))!.itens[0].qtd_recebida).toBe(4);
    await expect(receber(p2, i2, 1, nota(`${NF}9`, 95))).rejects.toThrow(/já foi registrada com valor total/);
    // Duas entregas ao mesmo tempo com uma nota nova: os dois recebimentos entram, o título sai uma vez só.
    const [x, y] = await Promise.all([receber(p2, i2, 3, nota(`${NF}8`, 54)), receber(p2, i2, 3, nota(`${NF}8`, 54))]);
    expect([x.titulo, y.titulo].filter(Boolean)).toHaveLength(0);await fix.revisar(x.id,u.fin);
    expect(await titulosDaNota(`${NF}8`)).toHaveLength(1);
    expect((await pd.obterPedido(u.almox, p2))!.status_recebimento).toBe("recebido");
    // Compras não dá entrada de material; almoxarifado não estorna recebimento.
    await expect(rc.registrarRecebimento(u.comp, d)).rejects.toThrow(/almoxarifado/);
    await expect(rc.registrarRecebimento(u.comp, { ...d, chave_envio: randomUUID() })).rejects.toThrow(/almoxarifado/);
  });

  it("estorno com histórico e saldo de volta; movimento de recebimento só pelo recebimento", async () => {
    const antes = (await saldo(cone)).disponivel;
    await expect(est.estornarMovimento(u.almox, baixa15, "x", randomUUID())).rejects.toThrow(/motivo/);
    const e = await est.estornarMovimento(u.almox, baixa15, "Baixa lançada no setor errado", randomUUID());
    expect((await saldo(cone)).disponivel).toBe(antes + 15);
    const o = (await est.obterMovimento(u.almox, baixa15))!;
    expect(o.estornado_por_numero).toBe(e.numero);
    const em = (await est.obterMovimento(u.almox, e.id))!;
    expect(em).toMatchObject({ tipo: "ajuste_entrada", origem_tipo: "estorno", estorno_de_numero: o.numero, motivo_estorno: "Baixa lançada no setor errado" });
    await expect(est.estornarMovimento(u.almox, baixa15, "De novo, por engano", randomUUID())).rejects.toThrow(/já foi estornado/);
    await expect(est.estornarMovimento(u.almox, e.id, "Estornar o estorno", randomUUID())).rejects.toThrow(/não é estornado/);
    const movRec = (await db.one<{ id: string }>("SELECT movimento_id id FROM cmp_recebimento_itens ri JOIN cmp_recebimentos r ON r.id = ri.recebimento_id WHERE r.pedido_id = $1 LIMIT 1", [pedido]))!.id;
    await expect(est.estornarMovimento(u.almox, movRec, "Tentativa direta", randomUUID())).rejects.toThrow(/pelo recebimento/);
  });

  it("lote e validade quando o cadastro exige; entrada avulsa sem financeiro", async () => {
    const hoje = new Date().toISOString().slice(0, 10);
    const ent0 = (x: object) => est.registrarEntradaAvulsa(u.almox, est.EntradaAvulsa.parse({ item_id: soro, local_id: local, origem_tipo: "doacao", quantidade: 24, data_movimento: hoje, chave_envio: randomUUID(), ...x }));
    await expect(ent0({})).rejects.toThrow(/exige lote/);
    await expect(ent0({ lote: "L-77" })).rejects.toThrow(/exige validade/);
    await expect(ent0({ lote: "L-77", validade: "2020-01-01" })).rejects.toThrow(/vencida/);
    const m = await ent0({ lote: "L-77", validade: "2028-06-30", documento_ref: "Termo de doação 12/2026" });
    expect((await est.obterMovimento(u.almox, m.id))!).toMatchObject({ origem_tipo: "doacao", lote: "L-77", validade: "2028-06-30", documento_fiscal: null });
    const linhas = await est.saldosPorLocal(u.almox, { q: `SORO-${suf}` });
    expect(linhas[0]).toMatchObject({ fisico: 24, validade_proxima: "2028-06-30" });
    await expect(est.darBaixa(u.almox, est.Baixa.parse({ item_id: soro, local_id: local, quantidade: 2, motivo: "dispensacao", destino_tipo: "dispensacao", destino_descricao: "DM", data_movimento: hoje, chave_envio: randomUUID() })))
      .rejects.toThrow(/lote/);
  });

  it("serviço: aceite sem entrada física, estorno antes da conferência e título apenas no reaceite", async () => {
    const p = await fix.minuta(u.comp,u.delegado,pd.PedidoEntrada.parse({
      entidade_id: ent, fornecedor_id: forn, natureza: "servico", condicao_pagamento: "15 dias", frete: 0, desconto_geral: 0, cotacoes: [], chave_envio: randomUUID(),
      justificativa_direto: "Manutenção do gramado do CT", itens: [linha(null, 1, 800, "Manutenção do gramado (dezembro)", "sv")],
    }));
    await pd.aprovarPedido(u.delegado, p, null, randomUUID());
    await fix.enviar(p,u.comp);
    const i = await itemDo(p);
    const d = rc.RecebimentoEntrada.parse({ pedido_id: p, data_recebimento: fix.hoje(), documento: { tipo: "nfse",municipio:"Catalão", numero: `${NF}7`, data_emissao: fix.hoje(), valor_total: 800 },
      chave_envio: randomUUID(), itens: [{ pedido_item_id: i, quantidade: 1 }] });
    await expect(rc.registrarRecebimento(u.almox, d)).rejects.toThrow(/Compras/);
    const r = await rc.registrarRecebimento(u.comp, d);
    expect(r.titulo).toBeNull();
    expect((await rc.recebimentosDoPedido(p))[0].itens[0].movimento).toBeNull();
    expect((await pd.obterPedido(u.comp, p))!.status_recebimento).toBe("recebido");
    await expect(rc.estornarRecebimento(u.almox, r.id, "Serviço refeito")).rejects.toThrow(/presidência/);
    const e = await rc.estornarRecebimento(u.pres, r.id, "Serviço não foi concluído");
    expect(e.titulo_cancelado).toBe(r.titulo);
    expect((await titulosDaNota(`${NF}7`)).length).toBe(0);
    expect((await pd.obterPedido(u.comp, p))!.status_recebimento).toBe("pendente");
    // Reaceite com a mesma nota gera um título novo (o anterior ficou cancelado, com histórico).
    const r2 = await rc.registrarRecebimento(u.comp, { ...d, chave_envio: randomUUID() });
    await fix.revisar(r2.id,u.fin);
    expect((await titulosDaNota(`${NF}7`)).map((t) => t.cancelado).sort()).toEqual([false]);
  });

  it("em produção sem integração financeira, o recebimento entra e o título fica pendente", async () => {
    const p = await pedidoAprovado([linha(cone, 5, 9)]);
    const i = await itemDo(p);
    const antes = process.env.VERCEL_ENV;
    process.env.VERCEL_ENV = "production";
    try {
      const r = await receber(p, i, 5, nota(`${NF}6`, 45));
      expect(r).toMatchObject({ titulo: null, titulo_situacao: "pendente" });
      expect(await titulosDaNota(`${NF}6`)).toHaveLength(0);
    } finally {
      process.env.VERCEL_ENV = antes;
    }
  });
});
