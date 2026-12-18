import {pagarTeste} from "./tesouraria-fixture"
import * as fix from "./compra-fixture"
/**
 * Etapa 17: validação integrada com os usuários simulados do ambiente de desenvolvimento (um por perfil), só com
 * dados fictícios. Roda apenas com E2E_DATABASE_URL apontando para o banco de desenvolvimento:
 *   E2E_DATABASE_URL=postgres://.../crac npx vitest run tests/integrado.e2e.test.ts
 * Cada processo é feito pelo perfil que o faz no clube; ao fim de cada um, as listas e relatórios de quem acompanha
 * são abertos para conferir vínculos e saldos (a conferência pela tela fica no roteiro e2e em Playwright).
 */
import { randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const URL = process.env.E2E_DATABASE_URL;
if (URL) process.env.DATABASE_URL = URL;

describe.skipIf(!URL)("processos ponta a ponta com perfis simulados", () => {
  let db: typeof import("@/server/db");
  type U = Parameters<typeof import("@/server/compras/pedidos")["obterPedido"]>[0];
  const u: Record<string, U> = {};
  let ent: string, suf: string;
  const ids: Record<string, string | number> = {};
  const hoje = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
  const mod = async () => ({
    db: await import("@/server/db"), est: await import("@/server/estoque"), cd: await import("@/server/nutricao/cardapios"), rq: await import("@/server/compras/requisicoes"),
    pd: await import("@/server/compras/pedidos"), rc: await import("@/server/compras/recebimentos"), tt: await import("@/server/finance/titulos"),
    gr: await import("@/server/finance/gerencial"), crm: await import("@/server/comercial/crm"), ct: await import("@/server/juridico/contratos"),
    el: await import("@/server/futebol/elenco"), cfg: await import("@/server/configuracao"), pend: await import("@/server/pendencias"),
  });
  let m: Awaited<ReturnType<typeof mod>>;

  beforeAll(async () => {
    if (/neon\.tech|vercel/.test(URL!)) throw new Error("E2E_DATABASE_URL parece produção.");
    m = await mod();
    db = m.db;
    suf = randomUUID().slice(0, 4).toUpperCase();
    ent = (await db.one<{ id: string }>("SELECT id FROM entidades WHERE nome_curto = 'CRAC'"))!.id;
    for (const [k, email] of Object.entries({ nut: "nutri@teste.local", coz: "cozinha@teste.local", exec: "comissao@teste.local", comp: "comprador@teste.local",
      almox: "almox@teste.local", fin: "fin2@teste.local", com: "comercial@teste.local", jur: "juridico@teste.local", pres: "presidente@teste.local", t20: "treinador20@teste.local" })) {
      const r = await db.one<U>("SELECT id, email, nome, perfil, trocar_senha FROM usuarios WHERE email = $1 AND ativo", [email]);
      if (!r) throw new Error(`Usuário simulado ausente: ${email}`);
      u[k] = r;
    }
    u.delegado=await fix.delegadoTeste(await fix.pessoa(ent,"administrativo"));
  });
  afterAll(async () => {
    writeFileSync("/tmp/e2e17_ids.json", JSON.stringify(ids));
    await db?.encerrarPool();
  });

  it("1. compra de alimentos até o consumo na cozinha", async () => {
    const { est, cd, rq, pd, rc } = m;
    const cozinha = (await db.one<{ id: string }>("SELECT local_cozinha_id id FROM nut_parametros WHERE id"))!.id;
    const almox = (await db.one<{ id: string }>("SELECT local_almoxarifado_id id FROM nut_parametros WHERE id"))!.id;
    const cc = (await db.one<{ id: string }>("SELECT COALESCE((SELECT centro_custo_id FROM nut_parametros WHERE id), (SELECT id FROM centros_custo WHERE codigo = 'ALI')) id"))!.id;
    const feijao = await est.criarItem(u.almox, { codigo: `FEIJ-${suf}`, descricao: `Feijão carioca (fictício ${suf})`, unidade: "kg", categoria: "Alimentos", estoque_minimo: 0, custo_referencia: 8 });
    ids.feijao = feijao;
    const ficha = await cd.salvarFicha(u.nut, null, cd.FichaEntrada.parse({ nome: `Feijão do almoço ${suf}`, categoria: "guarnicao", rendimento_porcoes: 40, porcao_g: 120,
      ingredientes: [{ item_id: feijao, quantidade: 4, unidade: "kg" }] }));
    // Hoje (ou o dia livre mais recente) num público sem cardápio: o cardápio é único por data e público, e o preparo
    // só se confirma no dia da refeição ou depois.
    let dia = "", publico = "";
    busca: for (let i = 0; i < 60; i++) {
      const d = new Date(Date.parse(`${hoje()}T12:00:00Z`) - i * 86400000).toISOString().slice(0, 10);
      for (const pb of ["funcionarios", "comissao", "geral", "base", "profissional"])
        if (!(await db.one("SELECT 1 FROM nut_cardapios WHERE data = $1 AND publico = $2 AND status <> 'cancelado'", [d, pb]))) { dia = d; publico = pb; break busca; }
    }
    const k = await cd.salvarCardapio(u.nut, null, cd.CardapioEntrada.parse({ data: dia, publico, chave_envio: randomUUID(),
      refeicoes: [{ tipo: "almoco", horario: "12:00", porcoes_previstas: 40, preparos: [{ ficha_id: ficha, porcoes: 40 }] }] }));
    await cd.mudarStatusCardapio(u.nut, k, "publicado", null);
    // Sem feijão no clube: a cozinha pede a compra do que falta.
    const r = await cd.requisitarFaltas(u.coz, dia, randomUUID());
    await m.rq.aprovarRequisicao(u.delegado, r.id, null);
    const ri = (await db.one<{ id: string }>("SELECT id FROM cmp_requisicao_itens WHERE requisicao_id = $1", [r.id]))!.id;
    const forn = (await db.one<{ id: string }>("SELECT id FROM parceiros WHERE 'fornecedor' = ANY(papeis) AND ativo ORDER BY criado_em LIMIT 1"))!.id;
    const ped = await fix.minuta(u.comp,u.delegado,pd.PedidoEntrada.parse({ entidade_id: ent, fornecedor_id: forn, condicao_pagamento: "28 dias", frete: 0, desconto_geral: 0, cotacoes: [],
      chave_envio: randomUUID(), itens: [{ requisicao_item_id: ri, descricao: "Feijão carioca", unidade: "kg", quantidade: 4, valor_unitario: 8.5, desconto: 0, rateio: [{ centro_custo_id: cc, percentual: 100 }] }] }));
    await pd.aprovarPedido(u.delegado, ped, null, randomUUID());
    await fix.enviar(ped,u.comp);
    const pi = (await db.one<{ id: string }>("SELECT id FROM cmp_pedido_itens WHERE pedido_id = $1", [ped]))!.id;
    // Recebe no almoxarifado e a cozinha transfere para o dia.
    const entrega=await rc.registrarRecebimento(u.almox, rc.RecebimentoEntrada.parse({ pedido_id: ped, data_recebimento: hoje(), chave_envio: randomUUID(),
      documento: { tipo: "recibo",municipio:"Catalão", numero: String(800000 + Math.floor(Math.random() * 99999)), data_emissao: hoje(), valor_total: 34 },
      itens: [{ pedido_item_id: pi, quantidade: 4, local_id: almox }] }));
    await fix.revisar(entrega.id,u.fin);
    expect((await est.disponivelItemLocal(feijao, almox)).fisico).toBe(4);
    await cd.abastecerCozinha(u.coz, dia, [{ item_id: feijao, quantidade: 4 }], randomUUID());
    expect([(await est.disponivelItemLocal(feijao, almox)).fisico, (await est.disponivelItemLocal(feijao, cozinha)).fisico]).toEqual([0, 4]);
    const almoco = (await cd.obterCardapio(u.coz, k))!.refeicoes[0].id;
    await cd.confirmarPreparo(u.coz, almoco, cd.ProducaoEntrada.parse({ porcoes_servidas: 38, sobra_porcoes: 2, sobra_destino: "descartada", descarte_kg: 0.2,
      itens: [{ item_id: feijao, consumo: 3.8, perda: 0 }], chave: randomUUID() }));
    expect((await est.disponivelItemLocal(feijao, cozinha)).fisico).toBe(0.2);
    // Vínculos: requisição -> pedido -> recebimento -> título; movimentos com origem.
    const pedido = (await pd.obterPedido(u.comp, ped))!;
    expect(pedido.itens[0].requisicao).toBe(r.numero);
    const movs = await db.query<{ origem_tipo: string; tipo: string; q: string }>(
      "SELECT origem_tipo, tipo, quantidade::text q FROM est_movimentos WHERE item_id = $1 ORDER BY criado_em, tipo", [feijao]);
    expect(movs.map((x) => `${x.origem_tipo}:${x.tipo}:${Number(x.q)}`)).toEqual(["recebimento_compra:entrada:4", "transferencia:entrada:4", "transferencia:saida:4", "baixa:saida:3.8"]);
    const titulo = await db.one<{ numero: string; valor: string }>(
      `SELECT t.numero, t.valor_total::text valor FROM fin_titulos t JOIN fin_documentos_fiscais d ON d.id::text = t.origem_id
       JOIN cmp_recebimentos rr ON rr.documento_fiscal_id = d.id WHERE rr.pedido_id = $1`, [ped]);
    expect(titulo).toMatchObject({ valor: "34.00" });
    Object.assign(ids, { cardapio: k, dia, req_alim: r.id, ped_alim: ped, cozinha, almox, titulo_alim: titulo!.numero });
  });

  it("2. pedido até a conta a pagar (e o pagamento)", async () => {
    const { pd, rc, tt, gr } = m;
    const forn = (await db.one<{ id: string }>("SELECT id FROM parceiros WHERE 'fornecedor' = ANY(papeis) AND ativo ORDER BY criado_em DESC LIMIT 1"))!.id;
    const fut = (await db.one<{ id: string }>("SELECT id FROM centros_custo WHERE codigo = 'FUT'"))!.id;
    const ped = await fix.minuta(u.comp,u.delegado,pd.PedidoEntrada.parse({ entidade_id: ent, fornecedor_id: forn, condicao_pagamento: "30/60", frete: 0, desconto_geral: 0, cotacoes: [],
      chave_envio: randomUUID(), justificativa_direto: "Reposição de material de treino (fictício)",
      itens: [{ item_id: null, descricao: `Cones de treino ${suf}`, unidade: "un", quantidade: 40, valor_unitario: 12, desconto: 0, rateio: [{ centro_custo_id: fut, percentual: 100 }] }] }));
    // Executivo aprova (alçada até R$ 10 mil); comprador envia; almoxarifado recebe com a nota e as parcelas.
    await expect(pd.aprovarPedido(u.comp, ped, null, randomUUID())).rejects.toThrow();
    await pd.aprovarPedido(u.delegado, ped, null, randomUUID());
    await fix.enviar(ped,u.comp);
    const pi = (await db.one<{ id: string }>("SELECT id FROM cmp_pedido_itens WHERE pedido_id = $1", [ped]))!.id;
    const comprometido = async () => (await gr.movimentos()).filter((x) => x.tipo === "despesa" && (x.origem_id === ped || x.descricao.includes(`Cones de treino ${suf}`) || x.origem_numero.startsWith(numero)))
      .reduce((a, x) => ({ ...a, [x.estagio]: Math.round(((a[x.estagio] ?? 0) + x.valor) * 100) / 100 }), {} as Record<string, number>);
    const numero = (await pd.obterPedido(u.comp, ped))!.numero;
    expect(await comprometido()).toEqual({ pedido: 480 });
    const rec = await rc.registrarRecebimento(u.almox, rc.RecebimentoEntrada.parse({ pedido_id: ped, data_recebimento: hoje(), chave_envio: randomUUID(),
      documento: { tipo: "recibo",municipio:"Catalão", numero: String(700000 + Math.floor(Math.random() * 99999)), data_emissao: hoje(), valor_total: 480 },
      parcelas: [{ vencimento: hoje(), valor: 240 }, { vencimento: new Date(Date.parse(`${hoje()}T12:00:00Z`) + 30 * 86400000).toISOString().slice(0, 10), valor: 240 }],
      itens: [{ pedido_item_id: pi, quantidade: 40 }] }));
    expect(rec.titulo).toBeNull();const rev=await fix.revisar(rec.id,u.fin);rec.titulo=(await db.one("SELECT numero FROM fin_titulos WHERE id=$1",[rev]))!.numero;
    const t = (await db.one<{ id: string }>("SELECT id FROM fin_titulos WHERE numero = $1", [rec.titulo]))!.id;
    const det = (await tt.obterTitulo(u.fin, t))!;
    expect(det).toMatchObject({ tipo: "pagar", valor_total: 480, origem_tipo: "documento_fiscal" });
    const p1 = (await db.one<{ id: string }>("SELECT id FROM fin_parcelas WHERE titulo_id = $1 AND numero = 1", [t]))!.id;
    await pagarTeste(u.fin, tt.NovaBaixa.parse({ parcela_id: p1, data_baixa: hoje(), valor: 240, ...await fix.prova(t,u.fin), chave_envio: randomUUID() }));
    const cps = (await gr.movimentos()).filter((x) => x.origem_numero.startsWith(rec.titulo!) || (x.origem_tipo === "pedido" && x.origem_id === ped));
    expect(cps.reduce((a, x) => ({ ...a, [x.estagio]: (a[x.estagio] ?? 0) + x.valor }), {} as Record<string, number>)).toEqual({ titulo_aberto: 240, realizado: 240 });
    Object.assign(ids, { ped_cp: ped, titulo_cp: t, titulo_cp_numero: rec.titulo! });
  });

  it("3. patrocínio da oportunidade até a entrega da contrapartida", async () => {
    const { crm, ct, tt, cfg } = m;
    const T = await cfg.temporadaAtual();
    const parceiro = (await db.one<{ id: string }>(
      "INSERT INTO parceiros (tipo_pessoa, nome, nome_fantasia, papeis) VALUES ('PJ', $1, $2, '{cliente}') RETURNING id", [`Patrocinadora Fictícia ${suf} Ltda`, `Patrocinadora ${suf}`]))!.id;
    const op = await crm.criarOportunidade(u.com, crm.OportunidadeEntrada.parse({ parceiro_id: parceiro, temporada: T, cota: "Manga", valor: 36000 }));
    const opId = typeof op === "string" ? op : (op as { id: string }).id;
    await crm.adicionarProposta(u.com, opId, { valor: 36000, enviada_em: hoje(), validade: null, descricao: "Manga da camisa, 3 parcelas" });
    await crm.adicionarContrapartida(u.com, opId, { descricao: `Logo na manga ${suf}`, quantidade: "todos os jogos", prazo: hoje() });
    const tipo = (await db.one<{ id: string }>("SELECT id FROM jur_tipos WHERE codigo = 'patrocinio'"))!.id;
    const ini = hoje();
    const k = (await ct.criarContrato(u.com, ct.ContratoEntrada.parse({
      tipo_id: tipo, entidade_id: ent, partes: [{ parceiro_id: parceiro, papel: "Patrocinador" }], objeto: `Cota de manga temporada ${T} (fictício)`, vigencia_inicio: ini,
      vigencia_fim: `${T}-10-31`, valor_total: 36000, parcelas_qtd: 3, primeiro_vencimento: ini, intervalo_meses: 1, oportunidade_id: opId, chave_envio: randomUUID() }))).id;
    for (const [quem, a] of [[u.com, "enviar_revisao"], [u.jur, "revisar"], [u.pres, "aprovar"]] as const) await ct.executarAcao(quem, k, a);
    await ct.executarAcao(u.jur, k, "assinar", { data_assinatura: ini });
    const contrato = (await ct.obterContrato(u.jur, k))!;
    expect(contrato).toMatchObject({ status: expect.stringMatching(/assinado|vigente/), titulo_numero: expect.stringMatching(/^CR-/) });
    const p1 = (await db.one<{ id: string }>("SELECT p.id FROM fin_parcelas p WHERE p.titulo_id = $1 AND p.numero = 1", [contrato.titulo_id]))!.id;
    await pagarTeste(u.fin, tt.NovaBaixa.parse({ parcela_id: p1, data_baixa: hoje(), valor: 12000, forma: "transferencia", chave_envio: randomUUID() }));
    const o = (await crm.obterOportunidade(u.com, opId))!;
    expect(o.etapa).toBe("contratado");
    const cp = o.contrapartidas.find((x) => x.descricao === `Logo na manga ${suf}`)!;
    await expect(crm.atualizarContrapartida(u.com, opId, cp.id, "entregue", "")).rejects.toThrow(/evidência/);
    await crm.atualizarContrapartida(u.com, opId, cp.id, "entregue", "Fotos do jogo de estreia com a manga (fictício)");
    const depois = (await crm.obterOportunidade(u.com, opId))!;
    expect(depois.contrapartidas.find((x) => x.id === cp.id)).toMatchObject({ status: "entregue" });
    const pn = await crm.painel(u.fin, { de: `${Number(ini.slice(0, 4)) - 1}-01-01`, ate: `${T}-12-31`, temporada: T });
    expect(pn.contratos.find((x) => x.id === k)).toMatchObject({ valor: 36000, fonte: expect.stringMatching(/^título CR-/) });
    Object.assign(ids, { oportunidade: opId, contrato: k, contrato_numero: contrato.numero, titulo_cr: contrato.titulo_id!, parceiro_patro: parceiro });
  });

  it("4. atleta da base ao profissional", async () => {
    const { el, cfg } = m;
    const T = await cfg.temporadaAtual();
    const eq = async (c: string) => (await db.one<{ id: string }>("SELECT id FROM fut_equipes WHERE codigo = $1", [c]))!.id;
    const sub20 = await eq("SUB20"), pro = await eq("PRO");
    const nasc = `${T - 19}-03-10`;
    const at = (await db.one<{ id: number }>("INSERT INTO squad (nome, posicao, data_nascimento) VALUES ($1, 'Lateral direito', $2) RETURNING id", [`Joia Fictícia ${suf}`, nasc]))!.id;
    await el.vincularNovoAtleta(u.exec, at, sub20);
    expect((await el.elenco(u.exec, [sub20])).some((a) => a.id === at)).toBe(true);
    // O treinador do Sub-20 não promove; o executivo promove.
    const d = el.Movimentacao.parse({ equipe_id: pro, temporada: T, data: hoje(), observacao: "Subiu após o estadual sub-20 (fictício)", chave: randomUUID() });
    await expect(el.moverAtleta(u.t20, at, d)).rejects.toThrow();
    await el.moverAtleta(u.exec, at, d);
    expect((await el.elenco(u.exec, [sub20])).some((a) => a.id === at)).toBe(false);
    expect((await el.elenco(u.exec, [pro])).find((a) => a.id === at)).toMatchObject({ promovido: true, temporada: T });
    const a = (await el.obterAtleta(u.exec, at))!;
    expect(a.vinculos.map((v) => [v.equipe, v.fim === null])).toEqual(expect.arrayContaining([["Sub-20", false], ["Profissional", true]]));
    Object.assign(ids, { atleta: at, sub20, pro });
  });
});
