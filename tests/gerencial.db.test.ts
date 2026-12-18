import {delegadoTeste} from "./compra-fixture";
import {pagarTeste} from "./tesouraria-fixture"
import * as fix from "./compra-fixture"
/**
 * Etapa 12 com banco real (TEST_DATABASE_URL): compra que passa por pedido, título e baixa sem contar a despesa
 * duas vezes; patrocínio com parcelas paga, vencida e futura no fluxo de caixa; orçamento rastreável até a origem;
 * conciliação de extrato; permissões.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const URL = process.env.TEST_DATABASE_URL;
if (URL) process.env.DATABASE_URL = URL;

type U = { id: string; email: string; nome: string; perfil: "presidencia" | "administrativo" | "executivo" | "compras" | "almoxarifado" | "financeiro"; trocar_senha: boolean };

describe.skipIf(!URL)("financeiro gerencial no banco", () => {
  let db: typeof import("@/server/db");
  let pd: typeof import("@/server/compras/pedidos");
  let rc: typeof import("@/server/compras/recebimentos");
  let tt: typeof import("@/server/finance/titulos");
  let gr: typeof import("@/server/finance/gerencial");
  let orc: typeof import("@/server/finance/orcamento");
  const u: Record<string, U> = {};
  let ent: string, ccA: string, ccB: string, ccCom: string, local: string, forn: string, patro: string, natMat: string, natPat: string, conta: string, suf: string;

  beforeAll(async () => {
    if (/neon\.tech|vercel/.test(URL!)) throw new Error("TEST_DATABASE_URL parece produção.");
    db = await import("@/server/db");
    pd = await import("@/server/compras/pedidos");
    rc = await import("@/server/compras/recebimentos");
    tt = await import("@/server/finance/titulos");
    gr = await import("@/server/finance/gerencial");
    orc = await import("@/server/finance/orcamento");
    suf = randomUUID().slice(0, 6).toUpperCase();
    ent = (await db.one<{ id: string }>("SELECT id FROM entidades WHERE nome_curto = 'CRAC'"))!.id;
    const mk = async (perfil: U["perfil"], nome: string) => {
      const r = await db.one<{ id: string }>("INSERT INTO usuarios (email, nome, senha_hash, perfil, trocar_senha) VALUES ($1,$2,'x',$3,false) RETURNING id",
        [`${nome.toLowerCase().replace(/ /g, "-")}-${suf.toLowerCase()}@t.local`, nome, perfil]);
      await db.query("INSERT INTO usuario_entidades VALUES ($1, $2)", [r!.id, ent]);
      return { id: r!.id, email: "", nome, perfil, trocar_senha: false } as U;
    };
    u.comp = await mk("compras", "Comprador G");
    u.exec=await mk("executivo","Executivo G");
    u.delegado = await delegadoTeste(await mk("administrativo", "Delegado de compras"));
    u.almox = await mk("almoxarifado", "Almoxarife G");
    u.pres = await mk("presidencia", "Presidente G");
    u.fin = await mk("financeiro", "Financeiro G");
    const novoCc = async (cod: string, nome: string) => (await db.one<{ id: string }>("INSERT INTO centros_custo (nome, codigo, ativo, entidade_id) VALUES ($1, $2, true, $3) RETURNING id", [`${nome} ${suf}`, `${cod}${suf}`, ent]))!.id;
    ccA = await novoCc("FA", "Futebol profissional teste");
    ccB = await novoCc("FB", "Base teste");
    ccCom = await novoCc("CM", "Comercial teste");
    local = (await db.one<{ id: string }>("SELECT id FROM est_locais WHERE nome = 'Almoxarifado'"))!.id;
    const doc = () => String(Math.floor(Math.random() * 1e14)).padStart(14, "0");
    forn = (await db.one<{ id: string }>("INSERT INTO parceiros (tipo_pessoa, nome, documento, papeis) VALUES ('PJ', $1, $2, '{fornecedor}') RETURNING id", [`Fornecedor Fictício ${suf}`, doc()]))!.id;
    patro = (await db.one<{ id: string }>("INSERT INTO parceiros (tipo_pessoa, nome, documento, papeis) VALUES ('PJ', $1, $2, '{cliente}') RETURNING id", [`Patrocinador Fictício ${suf}`, doc()]))!.id;
    natMat = (await db.one<{ id: string }>("INSERT INTO categorias (nome, tipo) VALUES ($1, 'despesa') RETURNING id", [`Material teste ${suf}`]))!.id;
    natPat = (await db.one<{ id: string }>("INSERT INTO categorias (nome, tipo) VALUES ($1, 'receita') RETURNING id", [`Patrocínio teste ${suf}`]))!.id;
    conta = (await db.one<{ id: string }>("INSERT INTO contas (nome, banco, saldo_inicial, ativo, entidade_id, verificada_em, saldo_validado,data_saldo_inicial) VALUES ($1, 'Banco Fictício', 0, true, $2,now(),true,'2026-01-01') RETURNING id", [`Conta teste ${suf}`, ent]))!.id;
    await db.query("UPDATE cmp_parametros SET cotacoes_minimas = 3, cotacao_a_partir_de = 100000, pedido_direto_permitido = true, pedido_direto_limite = 100000, natureza_padrao_id = $1 WHERE id", [natMat]);
  });
  afterAll(async () => { await db?.encerrarPool(); });

  const nossos = async () => (await gr.movimentos()).filter((m) => [ccA, ccB, ccCom].includes(m.centro_custo_id ?? ""));
  const soma = (xs: { valor: number }[]) => Math.round(xs.reduce((a, x) => a + x.valor, 0) * 100) / 100;
  const porEstagio = async (cc: string) => {
    const ms = (await nossos()).filter((m) => m.centro_custo_id === cc);
    return Object.fromEntries(["pedido", "sem_titulo", "titulo_aberto", "realizado"].map((e) => [e, soma(ms.filter((m) => m.estagio === e))]));
  };

  let pedido: string, titulo: string;

  it("compra: pedido -> nota e título -> baixa; cada real fica em um estágio só e o total por centro não duplica", async () => {
    const id = await fix.minuta(u.comp,u.delegado,pd.PedidoEntrada.parse({
      entidade_id: ent, fornecedor_id: forn, condicao_pagamento: "30/60/90", frete: 0, desconto_geral: 0, cotacoes: [], chave_envio: randomUUID(),
      justificativa_direto: "Material de treino para profissional e base",
      itens: [{ item_id: null, descricao: "Colete de treino", unidade: "un", quantidade: 100, valor_unitario: 9, desconto: 0,
        rateio: [{ centro_custo_id: ccA, percentual: 60 }, { centro_custo_id: ccB, percentual: 40 }] }],
    }));
    pedido = id;
    await pd.aprovarPedido(u.delegado, id, null, randomUUID());
    await fix.enviar(id,u.comp);

    // 1) Pedido aprovado e enviado: 900 comprometidos como pedido, 540 / 360 pelo rateio.
    expect(await porEstagio(ccA)).toEqual({ pedido: 540, sem_titulo: 0, titulo_aberto: 0, realizado: 0 });
    expect(await porEstagio(ccB)).toEqual({ pedido: 360, sem_titulo: 0, titulo_aberto: 0, realizado: 0 });
    const ped = (await nossos()).find((m) => m.estagio === "pedido")!;
    expect(ped).toMatchObject({ origem_tipo: "pedido", natureza_id: natMat, data_fluxo: null, href: `/compras/pedidos/${id}` });

    // 2) Recebe 100 de 100 com a nota inteira (900): o pedido deixa de ser compromisso; vira título em aberto.
    const pi = (await db.one<{ id: string }>("SELECT id FROM cmp_pedido_itens WHERE pedido_id = $1", [id]))!.id;
    const r = await rc.registrarRecebimento(u.almox, rc.RecebimentoEntrada.parse({
      pedido_id: id, data_recebimento: fix.hoje(), chave_envio: randomUUID(),
      documento: { tipo: "recibo",municipio:"Catalão", numero: String(700000 + Math.floor(Math.random() * 99999)), serie: "1", data_emissao: fix.hoje(), valor_total: 900 },
      parcelas: [{ vencimento: "2026-12-20", valor: 300 }, { vencimento: "2027-01-20", valor: 300 }, { vencimento: "2027-02-20", valor: 300 }],
      itens: [{ pedido_item_id: pi, quantidade: 100, local_id: local }],
    }));
    expect(r.titulo).toBeNull();titulo=await fix.revisar(r.id,u.fin);
    expect(await porEstagio(ccA)).toEqual({ pedido: 0, sem_titulo: 0, titulo_aberto: 540, realizado: 0 });
    expect(await porEstagio(ccB)).toEqual({ pedido: 0, sem_titulo: 0, titulo_aberto: 360, realizado: 0 });

    // 3) Paga a 1ª parcela sem encargos: 300 saem do caixa, o saldo em aberto cai 300.
    const p1 = (await db.one<{ id: string }>("SELECT id FROM fin_parcelas WHERE titulo_id = $1 AND numero = 1", [titulo]))!.id;
    await pagarTeste(u.fin, tt.NovaBaixa.parse({ parcela_id: p1, data_baixa: "2026-12-10", valor: 300, ...await fix.prova(titulo,u.fin,conta), chave_envio: randomUUID() }));
    expect(await porEstagio(ccA)).toEqual({ pedido: 0, sem_titulo: 0, titulo_aberto: 360, realizado: 180 });
    expect(await porEstagio(ccB)).toEqual({ pedido: 0, sem_titulo: 0, titulo_aberto: 240, realizado: 120 });
    // O lançamento gerado pela baixa não aparece de novo como lançamento.
    expect((await nossos()).filter((m) => m.origem_tipo === "lancamento")).toHaveLength(0);
    // Total por estágio = custo (900), nunca 1.800 ou 2.700.
    expect(soma((await nossos()).filter((m) => m.tipo === "despesa"))).toBe(900);
  });

  it("estorno da baixa devolve o valor ao título em aberto", async () => {
    const b = (await db.one<{ id: string }>("SELECT b.id FROM fin_baixas b JOIN fin_parcelas p ON p.id = b.parcela_id WHERE p.titulo_id = $1", [titulo]))!.id;
    await tt.estornarBaixa(u.pres, b, "Pagamento devolvido pelo banco");
    expect(await porEstagio(ccA)).toEqual({ pedido: 0, sem_titulo: 0, titulo_aberto: 540, realizado: 0 });
    const p1 = (await db.one<{ id: string }>("SELECT id FROM fin_parcelas WHERE titulo_id = $1 AND numero = 1", [titulo]))!.id;
    await pagarTeste(u.fin, tt.NovaBaixa.parse({ parcela_id: p1, data_baixa: "2026-12-10", valor: 300, ...await fix.prova(titulo,u.fin,conta), chave_envio: randomUUID() }));
  });

  it("patrocínio com parcelas paga, vencida e futura: fluxo separa realizado (recebimento) e previsto (vencimento)", async () => {
    const t = await tt.criarTitulo(u.fin, tt.NovoTitulo.parse({
      tipo: "receber", entidade_id: ent, parceiro_id: patro, natureza_id: natPat, centro_custo_id: ccCom, descricao: "Patrocínio máster (fictício)",
      competencia: "2026-10-01", valor_total: 30000, origem_tipo: "patrocinio", chave_envio: randomUUID(),
      parcelas: [{ vencimento: "2026-10-10", valor: 10000 }, { vencimento: "2026-11-10", valor: 10000 }, { vencimento: "2027-01-10", valor: 10000 }],
    }));
    const p1 = (await db.one<{ id: string }>("SELECT id FROM fin_parcelas WHERE titulo_id = $1 AND numero = 1", [t.id]))!.id;
    await pagarTeste(u.fin, tt.NovaBaixa.parse({ parcela_id: p1, data_baixa: "2026-10-15", valor: 10000, conta_id: conta, forma: "transferencia", chave_envio: randomUUID() }));
    const f = await gr.fluxoCaixa(u.fin, { de: "2026-10-01", ate: "2027-01-31", centro: ccCom }, "2026-12-10");
    const mes = (m: string) => f.meses.find((x) => x.mes === m)!;
    expect(mes("2026-10")).toMatchObject({ entradas_real: 10000, entradas_prev: 0 });
    expect(mes("2026-11")).toMatchObject({ entradas_real: 0, entradas_prev: 0 }); // venceu e não entrou: vai para o mês atual
    expect(mes("2026-12")).toMatchObject({ entradas_prev: 10000, vencido_receber: 10000 });
    expect(mes("2027-01")).toMatchObject({ entradas_prev: 10000, vencido_receber: 0 });
    expect(mes("2027-01").saldo_projetado).toBe(30000);
    const rec = (await nossos()).filter((m) => m.tipo === "receita");
    expect(rec.map((m) => [m.estagio, m.data_fluxo, m.valor]).sort()).toEqual([
      ["realizado", "2026-10-15", 10000], ["titulo_aberto", "2026-11-10", 10000], ["titulo_aberto", "2027-01-10", 10000]]);
    // Patrocínio é recorrente: cada parcela é receita do mês do vencimento, não tudo no mês do contrato.
    expect(rec.map((m) => m.competencia).sort()).toEqual(["2026-10-01", "2026-11-01", "2027-01-01"]);
  });

  it("orçamento: previsto x comprometido x realizado por centro e natureza, rastreável até a origem", async () => {
    await expect(orc.orcar(u.fin, { entidade_id: ent, centro_custo_id: ccA, natureza_id: natMat, de: "2026-12", ate: "2026-12", valor: 1000 })).rejects.toThrow(/presidência/);
    await expect(orc.orcar(u.pres, { entidade_id: ent, centro_custo_id: ccA, natureza_id: natPat, de: "2026-12", ate: "2026-12", valor: 1000 })).rejects.toThrow(/despesa/);
    await orc.orcar(u.pres, { entidade_id: ent, centro_custo_id: ccA, natureza_id: natMat, de: "2026-11", ate: "2026-12", valor: 500, observacao: "Material de treino" });
    await orc.orcar(u.pres, { entidade_id: ent, centro_custo_id: ccA, natureza_id: natMat, de: "2026-12", ate: "2026-12", valor: 700 });
    const hist = await db.query<{ competencia: string; valor_anterior: string | null; valor_novo: string }>(
      "SELECT competencia::text competencia, valor_anterior::text, valor_novo::text FROM fin_orcamento_historico WHERE centro_custo_id = $1 ORDER BY id", [ccA]);
    expect(hist).toEqual([
      { competencia: "2026-11-01", valor_anterior: null, valor_novo: "500.00" }, { competencia: "2026-12-01", valor_anterior: null, valor_novo: "500.00" },
      { competencia: "2026-12-01", valor_anterior: "500.00", valor_novo: "700.00" }]);

    const { linhas } = await gr.orcamentoComparado(u.fin, { de: "2026-11-01", ate: "2026-12-31", centro: ccA });
    const l = linhas.find((x) => x.natureza_id === natMat)!;
    // Competência: o pedido é de dez/2026 e o título herda a competência da nota (dez/2026).
    expect(l).toMatchObject({ orcado: 1200, titulo_aberto: 360, realizado: 180, comprometido: 360, total: 540, saldo: 660 });
    const origens = await gr.origensDaLinha(u.fin, { de: "2026-11-01", ate: "2026-12-31", centro: ccA, natureza: natMat });
    expect(soma(origens)).toBe(l.total);
    expect(origens.every((o) => o.href?.startsWith("/financeiro/titulos/"))).toBe(true);
    expect(new Set(origens.map((o) => o.origem_tipo))).toEqual(new Set(["titulo", "baixa"]));
    // O título de compra aponta para a nota e o pedido.
    expect((await db.one<{ origem_tipo: string }>("SELECT origem_tipo FROM fin_titulos WHERE id = $1", [titulo]))!.origem_tipo).toBe("documento_fiscal");
    expect(pedido).toBeTruthy();
    // Valor 0 remove o orçado do mês.
    await orc.orcar(u.pres, { entidade_id: ent, centro_custo_id: ccA, natureza_id: natMat, de: "2026-11", ate: "2026-11", valor: 0 });
    expect((await gr.orcamentoComparado(u.fin, { de: "2026-11-01", ate: "2026-12-31", centro: ccA })).linhas.find((x) => x.natureza_id === natMat)!.orcado).toBe(700);
  });

  it("permissões: executivo e compras não veem o gerencial; financeiro vê e concilia, não orça", async () => {
    await expect(gr.orcamentoComparado(u.exec, { de: "2026-01-01", ate: "2026-12-31" })).rejects.toThrow(/não acessa/);
    await expect(gr.fluxoCaixa(u.comp, { de: "2026-01-01", ate: "2026-12-31" }, "2026-12-10")).rejects.toThrow(/não acessa/);
    await expect(orc.importarExtrato(u.exec, conta, "x.csv", "Data;Valor\n01/12/2026;10")).rejects.toThrow(/não acessa/);
    await expect(orc.mapearGrupoFolha(u.fin, { grupo: "Elenco", entidade_id: ent, centro_custo_id: ccA, natureza_id: natMat })).rejects.toThrow(/presidência/);
  });

  it("conciliação: importa CSV, concilia o que bate por valor e data, não importa duas vezes e permite desfazer", async () => {
    const csv = ["Data;Histórico;Valor", "15/10/2026;TED RECEBIDA PATROCINADOR;10.000,00", "11/12/2026;PIX ENVIADO FORNECEDOR;-300,00", "22/12/2026;TARIFA PACOTE;-45,90"].join("\n");
    const imp = await orc.importarExtrato(u.fin, conta, "extrato.csv", csv);
    expect(imp).toMatchObject({ lidas: 3, novas: 3 });
    await expect(orc.importarExtrato(u.fin, conta, "extrato.csv", csv)).rejects.toThrow(/já foi importado/);
    expect(await orc.conciliarAutomatico(u.fin, conta)).toEqual({ conciliadas: 2 });
    const p = await orc.painelConciliacao(u.fin, conta);
    expect(p.linhas.map((l) => [l.valor, l.situacao]).sort()).toEqual([[-300, "conciliado"], [-45.9, "pendente"], [10000, "conciliado"]]);
    const tarifa = p.linhas.find((l) => l.valor === -45.9)!;
    await expect(orc.ignorarLinha(u.fin, tarifa.id, "")).rejects.toThrow(/por que/);
    await orc.ignorarLinha(u.fin, tarifa.id, "Tarifa lançada no fechamento do mês");
    const pix = p.linhas.find((l) => l.valor === -300)!;
    await orc.desfazerLinha(u.fin, pix.id);
    await expect(orc.conciliarManual(u.fin, pix.id, (await db.one<{ id: string }>("SELECT x.lancamento_id id FROM fin_extrato_linhas x WHERE x.valor = 10000 AND x.conta_id = $1", [conta]))!.id))
      .rejects.toThrow(/já está conciliado|não batem/);
    const lanc = p.livres.length ? null : (await db.one<{ id: string }>("SELECT l.id FROM lancamentos l WHERE l.conta_id = $1 AND l.valor = 300 AND l.situacao = 'realizado'", [conta]))!.id;
    await orc.conciliarManual(u.fin, pix.id, lanc!);
    const aud = await db.query<{ acao: string }>("SELECT acao FROM auditoria WHERE usuario_id = $1 ORDER BY id", [u.fin.id]);
    expect(aud.map((a) => a.acao)).toEqual(expect.arrayContaining(["conciliacao.importar", "conciliacao.automatica", "conciliacao.ignorar", "conciliacao.desfazer", "conciliacao.manual"]));
  });
});
