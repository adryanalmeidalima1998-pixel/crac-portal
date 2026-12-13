/**
 * Pedido de compra com banco real (TEST_DATABASE_URL, banco descartável com as migrations).
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const URL = process.env.TEST_DATABASE_URL;
if (URL) process.env.DATABASE_URL = URL;

type U = { id: string; email: string; nome: string; perfil: "presidencia" | "executivo" | "comissao" | "financeiro" | "compras"; trocar_senha: boolean };

describe.skipIf(!URL)("pedido de compra no banco", () => {
  let db: typeof import("@/server/db");
  let rq: typeof import("@/server/compras/requisicoes");
  let pd: typeof import("@/server/compras/pedidos");
  const u: Record<string, U> = {};
  let ent: string, cc: string, cc2: string, f1: string, f2: string, f3: string, reqId: string, reqItem: string;

  beforeAll(async () => {
    if (/neon\.tech|vercel/.test(URL!)) throw new Error("TEST_DATABASE_URL parece produção.");
    db = await import("@/server/db");
    rq = await import("@/server/compras/requisicoes");
    pd = await import("@/server/compras/pedidos");
    const suf = randomUUID().slice(0, 8);
    ent = (await db.one<{ id: string }>("SELECT id FROM entidades WHERE nome_curto = 'CRAC'"))!.id;
    const mk = async (perfil: U["perfil"], nome: string) => {
      const r = await db.one<{ id: string }>("INSERT INTO usuarios (email, nome, senha_hash, perfil, trocar_senha) VALUES ($1,$2,'x',$3,false) RETURNING id",
        [`${nome.toLowerCase().replace(/ /g, "-")}-${suf}@t.local`, nome, perfil]);
      await db.query("INSERT INTO usuario_entidades VALUES ($1, $2)", [r!.id, ent]);
      return { id: r!.id, email: "", nome, perfil, trocar_senha: false } as U;
    };
    u.sol = await mk("comissao", "Solicitante Comissão");
    u.exec = await mk("executivo", "Executivo");
    u.fin = await mk("financeiro", "Financeiro");
    u.comp = await mk("compras", "Comprador");
    u.pres = await mk("presidencia", "Presidente");
    cc = (await db.one<{ id: string }>("SELECT id FROM centros_custo WHERE codigo = 'SAU'"))!.id;
    cc2 = (await db.one<{ id: string }>("SELECT id FROM centros_custo WHERE id <> $1 AND ativo ORDER BY nome LIMIT 1", [cc]))!.id;
    const forn = async (nome: string, doc: string) =>
      (await db.one<{ id: string }>("INSERT INTO parceiros (tipo_pessoa, nome, documento, papeis, email) VALUES ('PJ', $1, $2, '{fornecedor}', $3) RETURNING id",
        [`${nome} ${suf}`, doc, `vendas@${suf}.com.br`]))!.id;
    const cnpj = () => String(Math.floor(Math.random() * 1e14)).padStart(14, "0");
    f1 = await forn("Fisio Distribuidora", cnpj());
    f2 = await forn("Med Esporte", cnpj());
    f3 = await forn("Casa do Fisioterapeuta", cnpj());
    await db.query("UPDATE cmp_parametros SET cotacoes_minimas = 3, cotacao_a_partir_de = 1000, pedido_direto_permitido = true, pedido_direto_limite = 2000 WHERE id");
    // Requisição aprovada: 20 bandagens a comprar.
    reqId = await rq.criarRequisicao(u.sol, {
      entidade_id: ent, area_id: cc, data_necessidade: "2099-03-01", prioridade: "alta", justificativa: "Bandagens para a pré-temporada", chave_envio: randomUUID(),
      itens: [{ item_id: null, descricao: "Bandagem elástica 5 cm", unidade: "rl", quantidade: 20, valor_unitario_estimado: 30, centro_custo_id: cc,
        justificativa: null, data_necessidade: null, usar_estoque: false, local_atendimento_id: null }],
    }, true);
    await rq.aprovarRequisicao(u.exec, reqId, null);
    reqItem = (await db.one<{ id: string }>("SELECT id FROM cmp_requisicao_itens WHERE requisicao_id = $1", [reqId]))!.id;
  });
  afterAll(async () => { await db?.encerrarPool(); });

  const pedido = (itens: object[], extra: object = {}) => pd.PedidoEntrada.parse({
    entidade_id: ent, fornecedor_id: f1, condicao_pagamento: "28 dias, boleto", prazo_entrega: "2099-02-15", frete: 0, desconto_geral: 0,
    itens, cotacoes: [], chave_envio: randomUUID(), ...extra,
  });
  const daReq = (q: number, vu = 29.9) => ({ requisicao_item_id: reqItem, descricao: "Bandagem", unidade: "rl", quantidade: q, valor_unitario: vu, desconto: 0, rateio: [{ centro_custo_id: cc, percentual: 100 }] });
  const direto = (q: number, vu: number) => ({ descricao: "Gelo em escamas (saco 5 kg)", unidade: "sc", quantidade: q, valor_unitario: vu, desconto: 0, rateio: [{ centro_custo_id: cc, percentual: 100 }] });
  const statusItem = async () => (await db.one<{ s: string }>("SELECT status_compra s FROM cmp_requisicao_itens WHERE id = $1", [reqItem]))!.s;
  const statusReq = async () => (await db.one<{ s: string }>("SELECT status s FROM cmp_requisicoes WHERE id = $1", [reqId]))!.s;

  let p1: string, p2: string;

  it("pedido vindo de requisição: compra parcial, vínculo por item e bloqueio do que excede", async () => {
    const d1 = pedido([daReq(12)]);
    p1 = (await pd.criarPedido(u.comp, d1, false)).id;
    // O mesmo formulário reenviado não cria outro pedido.
    expect(await pd.criarPedido(u.comp, d1, false)).toEqual({ id: p1, repetido: true });
    const a = (await pd.obterPedido(u.comp, p1))!;
    expect(a.numero).toMatch(/^PC-\d{4}-\d{4}$/);
    expect(a.origem).toBe("requisicao");
    expect(a.itens[0]).toMatchObject({ requisicao_id: reqId, requisicao_ordem: 1, descricao: "Bandagem elástica 5 cm", quantidade: 12, valor_total: 358.8 });
    expect(await statusItem()).toBe("em_cotacao");

    // Saldo: 20 autorizados, 12 no primeiro pedido -> 8. Pedir 10 é bloqueado; 8 passa.
    await expect(pd.criarPedido(u.comp, pedido([daReq(10)], { fornecedor_id: f2 }), false)).rejects.toThrow(/Saldo para este pedido: 8/);
    p2 = (await pd.criarPedido(u.comp, pedido([daReq(8)], { fornecedor_id: f2 }), false)).id;
    await expect(pd.criarPedido(u.comp, pedido([daReq(0.001)]), false)).rejects.toThrow(/Saldo para este pedido: 0/);
    // Editar o primeiro para mais do que o saldo também é bloqueado.
    await expect(pd.atualizarPedido(u.comp, p1, pedido([daReq(13)]))).rejects.toThrow(/autoriza 20 e já há 8/);
    expect((await pd.itensParaPedido(u.comp, null)).some((i) => i.id === reqItem)).toBe(false);
    // Requisição de outra situação ou pedido misto não passam.
    await expect(pd.criarPedido(u.comp, pedido([daReq(1), direto(1, 10)]), false)).rejects.toThrow(/todo de requisição ou todo direto/);
    // Solicitante não monta pedido nem vê o pedido; financeiro acompanha.
    await expect(pd.criarPedido(u.sol, pedido([daReq(1)]), false)).rejects.toThrow(/Compras/);
    expect(await pd.obterPedido(u.sol, p1)).toBeNull();
    expect((await pd.obterPedido(u.fin, p1))?.numero).toBe(a.numero);
  });

  it("aprovação por alçada, sem autoaprovação, e a mesma confirmação reenviada não grava de novo", async () => {
    await pd.enviarParaAprovacao(u.comp, p1);
    await expect(pd.aprovarPedido(u.fin, p1, null, randomUUID())).rejects.toThrow(/alçada/);
    await expect(pd.aprovarPedido(u.comp, p1, null, randomUUID())).rejects.toThrow(/montou/);
    expect((await pd.listarPedidos(u.exec, { escopo: "aprovar" })).map((x) => x.id)).toContain(p1);
    const chave = randomUUID();
    expect(await pd.aprovarPedido(u.exec, p1, "ok", chave)).toEqual({ repetido: false });
    expect(await pd.aprovarPedido(u.exec, p1, "ok", chave)).toEqual({ repetido: true });
    const a = (await pd.obterPedido(u.exec, p1))!;
    expect(a.status).toBe("aprovado");
    expect(a.historico.filter((h) => h.acao === "aprovar")).toHaveLength(1);
    expect(await statusItem()).toBe("em_cotacao"); // 12 de 20 comprometidos

    // Presidência montando e aprovando o próprio pedido: bloqueado.
    const pp = (await pd.criarPedido(u.pres, pedido([direto(2, 50)], { justificativa_direto: "Teste de autoaprovação no fluxo" }), true)).id;
    await expect(pd.aprovarPedido(u.pres, pp, null, randomUUID())).rejects.toThrow(/montou/);
    await pd.cancelarPedido(u.pres, pp, "Era só teste");
  });

  it("envio ao fornecedor: marcação, mesma confirmação ignorada, reenvio registrado", async () => {
    const chave = randomUUID();
    const d = { meio: "email" as const, destinatario: "vendas@fornecedor.com.br", observacao: null, chave };
    expect(await pd.marcarEnvio(u.comp, p1, d)).toEqual({ repetido: false });
    expect(await pd.marcarEnvio(u.comp, p1, d)).toEqual({ repetido: true });
    await pd.marcarEnvio(u.comp, p1, { ...d, meio: "whatsapp", chave: randomUUID() });
    const a = (await pd.obterPedido(u.comp, p1))!;
    expect(a.status).toBe("enviado");
    expect(a.envios.map((e) => e.meio)).toEqual(["email", "whatsapp"]);
    expect(a.historico.map((h) => h.acao).slice(-2)).toEqual(["enviar_fornecedor", "reenviar_fornecedor"]);
    expect(a.proxima).toMatch(/receber/);
  });

  it("aprovar o restante conclui a requisição; cancelar um pedido aprovado reabre e devolve o saldo", async () => {
    await pd.enviarParaAprovacao(u.comp, p2);
    await pd.aprovarPedido(u.exec, p2, null, randomUUID());
    expect(await statusItem()).toBe("comprado");
    expect(await statusReq()).toBe("concluida");
    await expect(pd.cancelarPedido(u.comp, p2, "Fornecedor sem estoque", randomUUID())).rejects.toThrow(/presidência/);
    await pd.cancelarPedido(u.pres, p2, "Fornecedor sem estoque", randomUUID());
    expect(await statusItem()).toBe("em_cotacao");
    expect(await statusReq()).toBe("aprovada");
    const saldo = (await pd.itensParaPedido(u.comp, [reqItem]))[0];
    expect([saldo.autorizado, saldo.em_pedidos, saldo.saldo]).toEqual([20, 12, 8]);
  });

  it("pedido direto segue a regra do clube; cotação exigida pelo valor", async () => {
    // Sem justificativa: salva como rascunho, mas não vai para aprovação.
    const sem = (await pd.criarPedido(u.comp, pedido([direto(10, 50)]), false)).id;
    await expect(pd.enviarParaAprovacao(u.comp, sem)).rejects.toThrow(/justificativa/);
    // Acima do limite de pedido direto (R$ 2.000).
    const alto = (await pd.criarPedido(u.comp, pedido([direto(100, 25)], { justificativa_direto: "Reposição urgente de gelo" }), false)).id;
    await expect(pd.enviarParaAprovacao(u.comp, alto)).rejects.toThrow(/até R\$/);
    // R$ 1.500 direto: permitido, mas pede 3 cotações (a partir de R$ 1.000).
    const d = pedido([direto(60, 25)], { justificativa_direto: "Reposição urgente de gelo" });
    const p = (await pd.criarPedido(u.comp, d, false)).id;
    await expect(pd.enviarParaAprovacao(u.comp, p)).rejects.toThrow(/3 cotações/);
    const cot = [
      { fornecedor_id: f1, valor_total: 1500, escolhida: true, prazo_entrega_dias: 2, condicao_pagamento: "28 dias" },
      { fornecedor_id: f2, valor_total: 1450, escolhida: false },
      { fornecedor_id: f3, valor_total: 1620, escolhida: false },
    ];
    await pd.atualizarPedido(u.comp, p, pd.PedidoEntrada.parse({ ...d, cotacoes: cot }));
    await expect(pd.enviarParaAprovacao(u.comp, p)).rejects.toThrow(/menor valor/);
    await pd.atualizarPedido(u.comp, p, pd.PedidoEntrada.parse({ ...d, cotacoes: cot, cotacao_justificativa: "Entrega em 2 dias; a mais barata entrega em 10" }));
    await pd.enviarParaAprovacao(u.comp, p);
    await pd.aprovarPedido(u.exec, p, null, randomUUID());
    expect((await pd.obterPedido(u.comp, p))!.cotacoes.find((c) => c.escolhida)?.fornecedor_id).toBe(f1);
    // Clube proíbe pedido direto.
    await db.query("UPDATE cmp_parametros SET pedido_direto_permitido = false WHERE id");
    const proibido = (await pd.criarPedido(u.comp, pedido([direto(1, 10)], { justificativa_direto: "Reposição urgente de gelo" }), false)).id;
    await expect(pd.enviarParaAprovacao(u.comp, proibido)).rejects.toThrow(/não permite/);
    await db.query("UPDATE cmp_parametros SET pedido_direto_permitido = true WHERE id");
  });

  it("totais apurados no servidor com centavos exatos e rateio entre centros", async () => {
    const d = pedido([
      { ...direto(3, 33.333), desconto: 0.99, rateio: [{ centro_custo_id: cc, percentual: 33.33 }, { centro_custo_id: cc2, percentual: 66.67 }] },
      direto(2.5, 10),
    ], { frete: 17.35, desconto_geral: 5, justificativa_direto: "Teste de totais exatos" });
    const p = (await pd.criarPedido(u.comp, d, false)).id;
    const a = (await pd.obterPedido(u.comp, p))!;
    expect([a.subtotal, a.desconto_itens, a.desconto_geral, a.frete, a.total]).toEqual([125, 0.99, 5, 17.35, 136.36]);
    const soma = await db.one<{ itens: string; rateio: string }>(
      `SELECT SUM(i.valor_total)::text itens, (SELECT SUM(r.valor) FROM cmp_pedido_rateios r JOIN cmp_pedido_itens x ON x.id = r.pedido_item_id WHERE x.pedido_id = $1)::text rateio
       FROM cmp_pedido_itens i WHERE i.pedido_id = $1`, [p]);
    expect(soma).toEqual({ itens: "136.36", rateio: "136.36" });
    expect(a.itens[0].rateio.map((r) => r.percentual)).toEqual([66.67, 33.33]);
  });
});
