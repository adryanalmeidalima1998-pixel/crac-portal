import {delegadoTeste} from "./compra-fixture";
import * as fix from "./compra-fixture"
/**
 * Etapa 8 com banco real (TEST_DATABASE_URL): do cardápio ao Estoque. Almoço que prevê 6 kg de arroz com 4 kg na
 * cozinha e 1 kg no almoxarifado: sugere transferir 1 e comprar 1; repõe pela requisição, pedido e recebimento
 * existentes; confirma 5,5 kg e sobra 0,5; reenvio não duplica; a cozinha não acessa dados individuais.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const URL = process.env.TEST_DATABASE_URL;
if (URL) process.env.DATABASE_URL = URL;

type Perfil = "nutricao" | "cozinha" | "administrativo" | "executivo" | "compras" | "almoxarifado" | "saude" | "financeiro";
type U = { id: string; email: string; nome: string; perfil: Perfil; trocar_senha: boolean };

describe.skipIf(!URL)("nutrição e cozinha no banco", () => {
  let db: typeof import("@/server/db");
  let cd: typeof import("@/server/nutricao/cardapios");
  let ac: typeof import("@/server/nutricao/acompanhamento");
  let est: typeof import("@/server/estoque");
  let rq: typeof import("@/server/compras/requisicoes");
  let pd: typeof import("@/server/compras/pedidos");
  let rc: typeof import("@/server/compras/recebimentos");
  const u: Record<string, U> = {};
  let ent: string, cc: string, cozinha: string, almox: string, dm: string, arroz: string, feijao: string, whey: string, forn: string, atleta: number, suf: string;
  const hoje = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);

  beforeAll(async () => {
    if (/neon\.tech|vercel/.test(URL!)) throw new Error("TEST_DATABASE_URL parece produção.");
    db = await import("@/server/db");
    cd = await import("@/server/nutricao/cardapios");
    ac = await import("@/server/nutricao/acompanhamento");
    est = await import("@/server/estoque");
    rq = await import("@/server/compras/requisicoes");
    pd = await import("@/server/compras/pedidos");
    rc = await import("@/server/compras/recebimentos");
    suf = randomUUID().slice(0, 6).toUpperCase();
    ent = (await db.one<{ id: string }>("SELECT id FROM entidades WHERE nome_curto = 'CRAC'"))!.id;
    const mk = async (perfil: Perfil, nome: string) => {
      const r = await db.one<{ id: string }>("INSERT INTO usuarios (email, nome, senha_hash, perfil, trocar_senha) VALUES ($1,$2,'x',$3,false) RETURNING id",
        [`${nome.toLowerCase().replace(/ /g, "-")}-${suf.toLowerCase()}@t.local`, nome, perfil]);
      await db.query("INSERT INTO usuario_entidades VALUES ($1, $2)", [r!.id, ent]);
      return { id: r!.id, email: "", nome, perfil, trocar_senha: false } as U;
    };
    u.nut = await mk("nutricao", "Nutricionista");
    u.coz = await mk("cozinha", "Cozinheira");
    u.delegado = await delegadoTeste(await mk("administrativo", "Delegado de compras"));
    u.comp = await mk("compras", "Comprador");
    u.almox = await mk("almoxarifado", "Almoxarife");
    u.sau = await mk("saude", "Médico");
    u.fin = await mk("financeiro", "Financeiro");
    cc = (await db.one<{ id: string }>("INSERT INTO centros_custo (codigo, nome) VALUES ($1, $2) RETURNING id", [`AL${suf.slice(0, 4)}`, `Alimentação ${suf}`]))!.id;
    cozinha = (await db.one<{ id: string }>("SELECT id FROM est_locais WHERE nome = 'Cozinha e refeitório'"))!.id;
    almox = (await db.one<{ id: string }>("SELECT id FROM est_locais WHERE nome = 'Almoxarifado'"))!.id;
    dm = (await db.one<{ id: string }>("SELECT id FROM est_locais WHERE nome = 'Departamento médico'"))!.id;
    await cd.salvarParametros(u.nut, { local_cozinha_id: cozinha, local_almoxarifado_id: almox, local_suplementos_id: dm, centro_custo_id: cc });
    const item = (codigo: string, descricao: string, unidade: string, categoria: string, custo: number, extra: object = {}) =>
      est.criarItem(u.almox, { codigo: `${codigo}-${suf}`, descricao, unidade, categoria, estoque_minimo: 0, custo_referencia: custo, ...extra });
    arroz = await item("ARROZ", "Arroz agulhinha tipo 1", "kg", "Alimentos", 6.5);
    feijao = await item("FEIJAO", "Feijão carioca", "kg", "Alimentos", 8);
    whey = await item("WHEY", "Whey protein (dose 30 g)", "dose", "Suplemento", 4.2, { controla_lote: true, controla_validade: true });
    const entrada = (it: string, local: string, q: number, extra: object = {}) => est.registrarEntradaAvulsa(u.almox, est.EntradaAvulsa.parse({
      item_id: it, local_id: local, origem_tipo: "saldo_inicial", quantidade: q, data_movimento: hoje(), chave_envio: randomUUID(), ...extra }));
    await entrada(arroz, cozinha, 4);
    await entrada(arroz, almox, 1);
    await entrada(feijao, cozinha, 10);
    await entrada(whey, dm, 6, { lote: "L-A", validade: "2027-03-01" });
    await entrada(whey, dm, 6, { lote: "L-B", validade: "2027-08-01" });
    forn = (await db.one<{ id: string }>("INSERT INTO parceiros (tipo_pessoa, nome, documento, papeis) VALUES ('PJ', $1, $2, '{fornecedor}') RETURNING id",
      [`Cerealista ${suf}`, String(Math.floor(Math.random() * 1e14)).padStart(14, "0")]))!.id;
    await db.query("UPDATE cmp_parametros SET cotacoes_minimas = 3, cotacao_a_partir_de = 100000, pedido_direto_permitido = true, pedido_direto_limite = 2000 WHERE id");
    atleta = (await db.one<{ id: number }>("INSERT INTO squad (nome, posicao) VALUES ($1, 'Volante') RETURNING id", [`Atleta ${suf}`]))!.id;
  });
  afterAll(async () => { await db?.encerrarPool(); });

  const saldo = async (item: string, local: string) => (await est.disponivelItemLocal(item, local)).fisico;
  let fichaArroz: string, cardapio: string, almoco: string;

  it("ficha de preparo com unidades: 5.000 g de arroz rendem 50 porções; a cozinha não cria ficha", async () => {
    const d = cd.FichaEntrada.parse({ nome: `Arroz branco ${suf}`, categoria: "guarnicao", rendimento_porcoes: 50, porcao_g: 180,
      ingredientes: [{ item_id: arroz, quantidade: 5000, unidade: "g" }] });
    fichaArroz = await cd.salvarFicha(u.nut, null, d);
    await expect(cd.salvarFicha(u.coz, null, { ...d, nome: `Outra ${suf}` })).rejects.toThrow(/nutrição/);
    await expect(cd.salvarFicha(u.nut, null, cd.FichaEntrada.parse({ ...d, nome: `Errada ${suf}`, ingredientes: [{ item_id: arroz, quantidade: 2, unidade: "l" }] }))).rejects.toThrow(/não converte/);
    expect((await cd.obterFicha(u.nut, fichaArroz))!.ingredientes[0]).toMatchObject({ quantidade: 5000, unidade: "g", unidade_item: "kg" });
  });

  it("cardápio publicado: almoço de 60 porções prevê 6 kg de arroz; a cozinha só vê depois de publicado", async () => {
    // Data isolada por execução: o cardápio é único por data e público.
    const dia = hoje();
    await db.query("UPDATE nut_cardapios SET status = 'cancelado' WHERE data = $1 AND publico = 'profissional' AND status <> 'cancelado'", [dia]);
    cardapio = await cd.salvarCardapio(u.nut, null, cd.CardapioEntrada.parse({
      data: dia, publico: "profissional", chave_envio: randomUUID(),
      refeicoes: [{ tipo: "almoco", horario: "12:00", porcoes_previstas: 60, preparos: [{ ficha_id: fichaArroz, porcoes: 60 }] }],
    }));
    expect(await cd.obterCardapio(u.coz, cardapio)).toBeNull();
    await expect(cd.mudarStatusCardapio(u.coz, cardapio, "publicado", null)).rejects.toThrow(/nutrição/);
    await cd.mudarStatusCardapio(u.nut, cardapio, "publicado", null);
    const k = (await cd.obterCardapio(u.coz, cardapio))!;
    almoco = k.refeicoes[0].id;
    expect(k.refeicoes[0].ingredientes.find((i) => i.item_id === arroz)).toMatchObject({ previsto: 6, unidade: "kg" });
  });

  it("abastecimento: com 4 kg na cozinha e 1 kg no almoxarifado sugere transferir 1 kg e comprar 1 kg", async () => {
    const op = await cd.operacaoDoDia(u.coz, hoje());
    expect(op.abastecimento.find((a) => a.item_id === arroz)).toMatchObject({ necessidade: 6, cozinha: 4, almoxarifado: 1, falta_cozinha: 2, transferir: 1, comprar: 1, situacao: "comprar" });
  });

  let req: string;
  it("repõe: transferência do almoxarifado (saída e entrada na mesma transação) e requisição só pelo que falta", async () => {
    const chave = randomUUID();
    expect(await cd.abastecerCozinha(u.coz, hoje(), [{ item_id: arroz, quantidade: 1 }], chave)).toEqual({ repetido: false, transferencias: 1 });
    expect(await cd.abastecerCozinha(u.coz, hoje(), [{ item_id: arroz, quantidade: 1 }], chave)).toEqual({ repetido: true, transferencias: 0 });
    expect([await saldo(arroz, cozinha), await saldo(arroz, almox)]).toEqual([5, 0]);
    const par = await db.query<{ tipo: string; local_id: string; par: string | null }>(
      "SELECT m.tipo, m.local_id, p.tipo par FROM est_movimentos m LEFT JOIN est_movimentos p ON p.id = m.par_id WHERE m.item_id = $1 AND m.origem_tipo = 'transferencia' ORDER BY m.tipo", [arroz]);
    expect(par).toEqual([{ tipo: "entrada", local_id: cozinha, par: "saida" }, { tipo: "saida", local_id: almox, par: "entrada" }]);
    // Sem saldo no almoxarifado, transferir de novo falha e nada muda.
    await expect(cd.abastecerCozinha(u.coz, hoje(), [{ item_id: arroz, quantidade: 1 }], randomUUID())).rejects.toThrow(/insuficiente/);
    const r = await cd.requisitarFaltas(u.coz, hoje(), randomUUID());
    req = r.id;
    expect(r).toMatchObject({ numero: expect.stringMatching(/^RC-\d{4}-\d{4}$/), repetido: false, erro_envio: null });
    const itens = await db.query<{ item_id: string; quantidade: string; centro: string }>("SELECT item_id, quantidade::text quantidade, centro_custo_id centro FROM cmp_requisicao_itens WHERE requisicao_id = $1", [req]);
    expect(itens).toEqual([{ item_id: arroz, quantidade: "1.000", centro: cc }]);
    expect((await db.one<{ status: string; area_id: string }>("SELECT status, area_id FROM cmp_requisicoes WHERE id = $1", [req]))).toEqual({ status: "aguardando_aprovacao", area_id: cc });
    // Já em compra: a sugestão não pede de novo.
    const op = await cd.operacaoDoDia(u.coz, hoje());
    expect(op.abastecimento.find((a) => a.item_id === arroz)).toMatchObject({ cozinha: 5, transferir: 0, em_compra: 1, comprar: 0, situacao: "aguardando_compra" });
    await expect(cd.requisitarFaltas(u.coz, hoje(), randomUUID())).rejects.toThrow(/Não falta nada/);
  });

  it("a compra segue o fluxo existente: aprovação, pedido, recebimento na cozinha", async () => {
    await rq.aprovarRequisicao(u.delegado, req, null);
    const ri = (await db.one<{ id: string }>("SELECT id FROM cmp_requisicao_itens WHERE requisicao_id = $1", [req]))!.id;
    const ped = await fix.minuta(u.comp,u.delegado,pd.PedidoEntrada.parse({
      entidade_id: ent, fornecedor_id: forn, condicao_pagamento: "28 dias", frete: 0, desconto_geral: 0, cotacoes: [], chave_envio: randomUUID(),
      itens: [{ requisicao_item_id: ri, descricao: "Arroz", unidade: "kg", quantidade: 1, valor_unitario: 6.9, desconto: 0, rateio: [{ centro_custo_id: cc, percentual: 100 }] }],
    }));
    await pd.aprovarPedido(u.delegado, ped, null, randomUUID());
    await fix.enviar(ped,u.comp);
    const pi = (await db.one<{ id: string }>("SELECT id FROM cmp_pedido_itens WHERE pedido_id = $1", [ped]))!.id;
    const r = await rc.registrarRecebimento(u.almox, rc.RecebimentoEntrada.parse({
      pedido_id: ped, data_recebimento: hoje(), chave_envio: randomUUID(), documento: { tipo: "recibo",municipio:"Catalão", numero: String(Math.floor(Math.random() * 1e8)), data_emissao: hoje(), valor_total: 6.9 },
      itens: [{ pedido_item_id: pi, quantidade: 1, local_id: cozinha }],
    }));
    expect(r.repetido).toBe(false);
    expect(await saldo(arroz, cozinha)).toBe(6);
    const op = await cd.operacaoDoDia(u.coz, hoje());
    expect(op.abastecimento.find((a) => a.item_id === arroz)).toMatchObject({ falta_cozinha: 0, em_compra: 0, comprar: 0, situacao: "ok" });
  });

  let producao: string;
  it("confirma o preparo com consumo real de 5,5 kg: saldo 0,5 kg; reenviar a mesma confirmação não baixa de novo", async () => {
    const chave = randomUUID();
    const d = cd.ProducaoEntrada.parse({ porcoes_servidas: 57, sobra_porcoes: 3, sobra_destino: "descartada", descarte_kg: 0.4, itens: [{ item_id: arroz, consumo: 5.5, perda: 0 }], chave });
    // Ingrediente fora da ficha e perda + consumo acima do saldo são recusados.
    await expect(cd.confirmarPreparo(u.coz, almoco, { ...d, chave: randomUUID(), itens: [{ item_id: feijao, consumo: 1, perda: 0 }] })).rejects.toThrow(/não está nas fichas/);
    await expect(cd.confirmarPreparo(u.coz, almoco, { ...d, chave: randomUUID(), itens: [{ item_id: arroz, consumo: 5.5, perda: 1 }] })).rejects.toThrow(/passa do saldo/);
    const a = await cd.confirmarPreparo(u.coz, almoco, d);
    producao = a.id;
    expect(a.repetido).toBe(false);
    expect(await saldo(arroz, cozinha)).toBe(0.5);
    expect(await cd.confirmarPreparo(u.coz, almoco, d)).toEqual({ id: producao, repetido: true });
    // Duas confirmações ao mesmo tempo com a mesma chave: uma baixa só.
    await Promise.allSettled([cd.confirmarPreparo(u.coz, almoco, d), cd.confirmarPreparo(u.coz, almoco, d)]);
    expect(await saldo(arroz, cozinha)).toBe(0.5);
    await expect(cd.confirmarPreparo(u.coz, almoco, { ...d, chave: randomUUID() })).rejects.toThrow(/já foi confirmado/);
    const baixas = await db.query<{ quantidade: string; motivo: string; centro: string }>(
      "SELECT quantidade::text quantidade, motivo, destino_centro_custo_id centro FROM est_movimentos WHERE origem_tipo = 'baixa' AND origem_id = $1", [producao]);
    expect(baixas).toEqual([{ quantidade: "5.500", motivo: "consumo", centro: cc }]);
    const op = await cd.operacaoDoDia(u.coz, hoje());
    const ref = op.refeicoes.find((r) => r.id === almoco)!;
    expect(ref.producao).toMatchObject({ porcoes_servidas: 57, sobra_porcoes: 3, sobra_destino: "descartada", descarte_kg: 0.4 });
    expect(ref.itens_producao).toEqual([expect.objectContaining({ previsto: 6, consumo: 5.5, perda: 0, custo: 35.75 })]);
  });

  it("estorno da confirmação devolve o saldo, fica no histórico e libera nova confirmação (com perda separada do consumo)", async () => {
    await expect(cd.estornarPreparo(u.coz, producao, "Pesagem errada", randomUUID())).rejects.toThrow(/nutrição/);
    const chave = randomUUID();
    await cd.estornarPreparo(u.nut, producao, "Pesagem lançada errada", chave);
    expect(await cd.estornarPreparo(u.nut, producao, "Pesagem lançada errada", chave)).toEqual({ repetido: true });
    expect(await saldo(arroz, cozinha)).toBe(6);
    await cd.confirmarPreparo(u.coz, almoco, cd.ProducaoEntrada.parse({ porcoes_servidas: 58, itens: [{ item_id: arroz, consumo: 5.5, perda: 0.3 }], chave: randomUUID() }));
    expect(await saldo(arroz, cozinha)).toBe(0.2);
    const h = (await db.query<{ acao: string }>("SELECT acao FROM nut_historico WHERE alvo_tipo = 'producao' AND alvo_id = $1 ORDER BY id", [almoco])).map((x) => x.acao);
    expect(h).toEqual(["confirmar", "estornar", "confirmar"]);
    expect((await cd.historicoDoDia(hoje())).some((x) => x.acao === "estornar")).toBe(true);
  });

  it("a cozinha opera sem acessar dados individuais; a nutrição registra avaliação, plano e hidratação", async () => {
    await expect(ac.listarAtletas(u.coz)).rejects.toThrow(/profissionais/);
    await expect(ac.obterAtleta(u.coz, atleta)).rejects.toThrow(/profissionais/);
    await expect(ac.registrarPlano(u.coz, atleta, ac.PlanoEntrada.parse({ inicio: hoje(), objetivo: "manutencao", chave_envio: randomUUID() }))).rejects.toThrow(/profissionais/);
    await expect(ac.saldoSuplementos(u.coz)).rejects.toThrow(/profissionais/);
    await expect(ac.listarAtletas(u.fin)).rejects.toThrow();
    await ac.registrarAvaliacao(u.nut, atleta, ac.AvaliacaoEntrada.parse({ data: hoje(), peso_kg: 78.4, estatura_cm: 181, gordura_pct: 11.2, metodo: "dobras", chave_envio: randomUUID() }));
    const p1 = await ac.registrarPlano(u.nut, atleta, ac.PlanoEntrada.parse({ inicio: hoje(), objetivo: "manutencao", kcal: 3200, proteina_g: 160, chave_envio: randomUUID() }));
    await ac.registrarPlano(u.nut, atleta, ac.PlanoEntrada.parse({ inicio: hoje(), objetivo: "ganho_massa", kcal: 3500, chave_envio: randomUUID() }));
    await ac.registrarHidratacao(u.sau, atleta, ac.HidratacaoEntrada.parse({ data: hoje(), sessao: "treino", duracao_min: 90, peso_pre_kg: 78.4, peso_pos_kg: 76.6, ingestao_ml: 800, urina_ml: 100, chave_envio: randomUUID() }));
    const a = (await ac.obterAtleta(u.nut, atleta))!;
    expect(a.avaliacoes[0]).toMatchObject({ peso_kg: 78.4, imc: 23.9 });
    expect(a.planos.map((p) => [p.objetivo, p.status])).toEqual([["ganho_massa", "ativo"], ["manutencao", "encerrado"]]);
    expect(a.planos.find((p) => p.id === p1)!.status).toBe("encerrado");
    expect(a.hidratacao[0]).toMatchObject({ perda_pct: 2.3, faixa: "alerta", taxa_sudorese_lh: 1.67, repor_ml: 2700 });
  });

  it("suplementação: dispensação registrada não baixa; a entrega confirmada baixa uma vez, pelo lote que vence antes", async () => {
    const s = await ac.saldoSuplementos(u.nut);
    expect(s.itens.find((i) => i.id === whey)).toMatchObject({ saldo_local: 12, validade_proxima: "2027-03-01" });
    const d = await ac.registrarDispensacao(u.nut, ac.DispensacaoEntrada.parse({ atleta_id: atleta, item_id: whey, quantidade: 8, posologia: "1 dose pós-treino", chave_envio: randomUUID() }));
    expect(await saldo(whey, dm)).toBe(12);
    await expect(ac.confirmarEntregaDispensacao(u.coz, d, "Atleta", randomUUID())).rejects.toThrow(/profissionais/);
    const chave = randomUUID();
    await ac.confirmarEntregaDispensacao(u.nut, d, `Atleta ${suf}`, chave);
    expect(await ac.confirmarEntregaDispensacao(u.nut, d, `Atleta ${suf}`, chave)).toEqual({ repetido: true });
    expect(await saldo(whey, dm)).toBe(4);
    const lotes = await db.query<{ lote: string; q: string; motivo: string; destino: string }>(
      "SELECT lote, quantidade::text q, motivo, destino_tipo destino FROM est_movimentos WHERE origem_id = $1 ORDER BY lote", [d]);
    expect(lotes).toEqual([{ lote: "L-A", q: "6.000", motivo: "dispensacao", destino: "dispensacao" }, { lote: "L-B", q: "2.000", motivo: "dispensacao", destino: "dispensacao" }]);
    const disp = (await ac.listarDispensacoes(u.nut, { atleta, todas: true }))[0];
    expect(disp).toMatchObject({ status: "entregue", lote: "L-A, L-B", movimento: expect.stringMatching(/^MOV-/) });
  });

  it("transferência pelo Estoque: exige permissão, trava o saldo e não duplica a mesma chave", async () => {
    const d = est.Transferencia.parse({ item_id: feijao, de_local_id: cozinha, para_local_id: almox, quantidade: 2, data_movimento: hoje(), chave_envio: randomUUID() });
    await expect(est.transferir(u.coz, d)).rejects.toThrow(/perfil/);
    const a = await est.transferir(u.almox, d);
    expect(await est.transferir(u.almox, d)).toMatchObject({ saida_id: a.saida_id, repetido: true });
    expect([await saldo(feijao, cozinha), await saldo(feijao, almox)]).toEqual([8, 2]);
    await expect(est.transferir(u.almox, { ...d, quantidade: 3, de_local_id: almox, para_local_id: cozinha, chave_envio: randomUUID() })).rejects.toThrow(/insuficiente/);
    await expect(est.transferir(u.almox, { ...d, para_local_id: cozinha, chave_envio: randomUUID() })).rejects.toThrow(/mesmo local/);
    await expect(est.estornarMovimento(u.almox, a.saida_id, "Teste de estorno", randomUUID())).rejects.toThrow(/Transferência/);
  });
});
