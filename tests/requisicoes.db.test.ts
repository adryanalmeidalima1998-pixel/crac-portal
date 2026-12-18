import {delegadoTeste} from "./compra-fixture";
/**
 * Fluxo da requisição com banco real (TEST_DATABASE_URL, banco descartável com as migrations).
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const URL = process.env.TEST_DATABASE_URL;
if (URL) process.env.DATABASE_URL = URL;

type U = { id: string; email: string; nome: string; perfil: "presidencia" | "administrativo" | "executivo" | "comissao" | "financeiro" | "compras" | "almoxarifado"; trocar_senha: boolean };

describe.skipIf(!URL)("requisição de compra no banco", () => {
  let db: typeof import("@/server/db");
  let rq: typeof import("@/server/compras/requisicoes");
  let est: typeof import("@/server/estoque");
  const u: Record<string, U> = {};
  let ent: string, cc: string, local: string, bola: string;

  beforeAll(async () => {
    if (/neon\.tech|vercel/.test(URL!)) throw new Error("TEST_DATABASE_URL parece produção.");
    db = await import("@/server/db");
    rq = await import("@/server/compras/requisicoes");
    est = await import("@/server/estoque");
    const suf = randomUUID().slice(0, 8);
    ent = (await db.one<{ id: string }>("SELECT id FROM entidades WHERE nome_curto = 'CRAC'"))!.id;
    const mk = async (perfil: U["perfil"], nome: string) => {
      const r = await db.one<{ id: string }>("INSERT INTO usuarios (email, nome, senha_hash, perfil, trocar_senha) VALUES ($1,$2,'x',$3,false) RETURNING id", [`${nome}-${suf}@t.local`.toLowerCase().replace(/ /g, "-"), nome, perfil]);
      await db.query("INSERT INTO usuario_entidades VALUES ($1, $2)", [r!.id, ent]);
      return { id: r!.id, email: "", nome, perfil, trocar_senha: false } as U;
    };
    u.sol = await mk("comissao", "Solicitante Comissão");
    u.delegado = await delegadoTeste(await mk("administrativo", "Delegado de compras"));
    u.fin = await mk("financeiro", "Financeiro");
    u.compras = await mk("compras", "Comprador");
    u.almox = await mk("almoxarifado", "Almoxarife");
    u.pres = await mk("presidencia", "Presidente");
    cc = (await db.one<{ id: string }>("SELECT id FROM centros_custo WHERE codigo = 'SAU'"))!.id;
    local = (await db.one<{ id: string }>("SELECT id FROM est_locais WHERE nome = 'Almoxarifado'"))!.id;
    bola = await est.criarItem(u.almox, { codigo: `FAIXA-${suf.toUpperCase()}`, descricao: "Faixa elástica de fisioterapia", unidade: "un", categoria: "DM", estoque_minimo: 0, custo_referencia: 35 });
    await est.movimentar(u.almox, { item_id: bola, local_id: local, tipo: "entrada", origem_tipo: "saldo_inicial", quantidade: 4, custo_unitario: 35, data_movimento: "2027-01-02", observacao: null, chave_envio: randomUUID() });
  });
  afterAll(async () => { await db?.encerrarPool(); });

  const entrada = (extra = {}) => ({
    entidade_id: ent, area_id: cc, data_necessidade: "2099-02-01", prioridade: "alta" as const, justificativa: "Reposição para a pré-temporada do DM",
    itens: [
      { item_id: bola, descricao: "Faixa elástica de fisioterapia", unidade: "un", quantidade: 10, valor_unitario_estimado: 40, centro_custo_id: cc,
        justificativa: null, data_necessidade: null, usar_estoque: true, local_atendimento_id: local },
      { item_id: null, descricao: "Gelo em escamas (saco 5 kg)", unidade: "sc", quantidade: 20, valor_unitario_estimado: 12.5, centro_custo_id: cc,
        justificativa: "Crioterapia", data_necessidade: null, usar_estoque: false, local_atendimento_id: null },
    ],
    chave_envio: randomUUID(), ...extra,
  });

  it("dois itens, um com saldo: aprova, reserva o estoque, abre a compra do restante e entrega", async () => {
    const id = await rq.criarRequisicao(u.sol, entrada(), false);
    let r = (await rq.obterRequisicao(u.sol, id))!;
    expect(r.numero).toMatch(/^RC-\d{4}-\d{4}$/);
    expect(r.status).toBe("rascunho");
    // 4 do almoxarifado (todo o disponível), 6 a comprar; gelo todo a comprar.
    expect(r.itens.map((i) => [i.qtd_estoque, i.qtd_compra])).toEqual([[4, 6], [0, 20]]);
    expect(r.valor).toBe(6 * 40 + 20 * 12.5);

    // Aprovador não vê rascunho; depois do envio, vê.
    expect(await rq.obterRequisicao(u.delegado, id)).toBeNull();
    await rq.enviarRequisicao(u.sol, id);
    expect((await rq.listarRequisicoes(u.delegado, { escopo: "aprovar" })).map((x) => x.id)).toContain(id);

    // Sem alçada: financeiro não aprova (nem enxerga); solicitante não autoaprova.
    await expect(rq.aprovarRequisicao(u.fin, id, null)).rejects.toThrow(/alçada/);
    expect(await rq.obterRequisicao(u.fin, id)).toBeNull();
    await expect(rq.aprovarRequisicao(u.sol, id, null)).rejects.toThrow(/própria/);

    // Devolve, solicitante ajusta e reenvia.
    await rq.devolverRequisicao(u.delegado, id, "Informe a quantidade certa de gelo");
    expect((await rq.obterRequisicao(u.sol, id))!.status).toBe("devolvida");
    const ajuste = entrada();
    ajuste.itens[1].quantidade = 16;
    await rq.atualizarRequisicao(u.sol, id, ajuste);
    await rq.enviarRequisicao(u.sol, id);

    // Aprovação pelo delegado (alçada até R$ 10 mil).
    await rq.aprovarRequisicao(u.delegado, id, "ok para a pré-temporada");
    r = (await rq.obterRequisicao(u.sol, id))!;
    expect(r.status).toBe("aprovada");
    expect(r.aprovador).toBe("Delegado de compras");
    expect(r.itens[0].reserva_status).toBe("ativa");
    expect(r.itens.map((i) => i.status_compra)).toEqual(["pendente", "pendente"]);

    // Saldo: 4 físicos, 4 reservados, 0 disponível. Baixa física ainda não aconteceu.
    const saldo = (await est.listarItens({ q: "Faixa elástica" })).find((i) => i.id === bola)!;
    expect([saldo.fisico, saldo.reservado, saldo.disponivel]).toEqual([4, 4, 0]);

    // Necessidade de compra que restou, na fila de Compras.
    const fila = (await rq.necessidadesDeCompra(u.compras)).filter((n) => n.requisicao_id === id);
    expect(fila.map((n) => [n.descricao, n.qtd_compra])).toEqual([["Faixa elástica de fisioterapia", 6], ["Gelo em escamas (saco 5 kg)", 16]]);
    await expect(rq.necessidadesDeCompra(u.sol)).rejects.toThrow(/perfil/);

    // Entrega confirmada pelo almoxarifado: aí sim sai do estoque.
    const pend = (await est.entregasPendentes(u.almox)).find((e) => e.requisicao_id === id)!;
    await expect(est.confirmarEntrega(u.compras, pend.id, "Fisio", randomUUID())).rejects.toThrow(/perfil/);
    const chave = randomUUID();
    await est.confirmarEntrega(u.almox, pend.id, "Fisioterapeuta", chave);
    expect((await est.confirmarEntrega(u.almox, pend.id, "Fisioterapeuta", chave)).repetido).toBe(true);
    const depois = (await est.listarItens({ q: "Faixa elástica" })).find((i) => i.id === bola)!;
    expect([depois.fisico, depois.reservado, depois.disponivel]).toEqual([0, 0, 0]);
    r = (await rq.obterRequisicao(u.sol, id))!;
    expect(r.itens[0].reserva_status).toBe("entregue");
    expect(r.status).toBe("aprovada"); // ainda falta comprar
    expect(r.historico.map((h) => h.acao)).toEqual(["criar", "enviar", "devolver", "editar", "enviar", "aprovar", "entrega"]);
  });

  it("bloqueia aprovação acima da alçada e deixa a presidência aprovar", async () => {
    const grande = entrada();
    grande.itens[1].quantidade = 1000; // 1000 x 12,50 + 6 x 40 = 12.740 > 10 mil do delegado
    grande.itens[0].usar_estoque = false;
    const id = await rq.criarRequisicao(u.sol, grande, true);
    await expect(rq.aprovarRequisicao(u.delegado, id, null)).rejects.toThrow(/alçada/);
    expect((await rq.listarRequisicoes(u.delegado, { escopo: "aprovar" })).some((x) => x.id === id)).toBe(false);
    await rq.aprovarRequisicao(u.pres, id, null);
    expect((await rq.obterRequisicao(u.pres, id))!.status).toBe("aprovada");
  });

  it("se o saldo acabou entre o envio e a aprovação, o que faltar vira compra (e respeita a alçada)", async () => {
    await est.movimentar(u.almox, { item_id: bola, local_id: local, tipo: "entrada", origem_tipo: "avulso", quantidade: 3, custo_unitario: null, data_movimento: "2027-01-05", observacao: null, chave_envio: randomUUID() });
    const id = await rq.criarRequisicao(u.sol, entrada({ itens: [{ ...entrada().itens[0], quantidade: 3 }] }), true);
    expect((await rq.obterRequisicao(u.sol, id))!.itens[0].qtd_estoque).toBe(3);
    // Outra requisição aprovada antes leva o saldo.
    const outra = await rq.criarRequisicao(u.delegado, entrada({ itens: [{ ...entrada().itens[0], quantidade: 2 }] }), true);
    await rq.aprovarRequisicao(u.pres, outra, null);
    await rq.aprovarRequisicao(u.delegado, id, null);
    const r = (await rq.obterRequisicao(u.sol, id))!;
    expect(r.itens.map((i) => [i.qtd_estoque, i.qtd_compra])).toEqual([[1, 2]]);
    expect(r.historico.find((h) => h.acao === "aprovar")!.detalhes.ajustes_de_estoque).toEqual([{ item: 1, pedido_estoque: 3, reservado: 1 }]);
  });

  it("cancelamento e recusa pedem motivo e ficam no histórico; anexo respeita tamanho", async () => {
    const id = await rq.criarRequisicao(u.sol, entrada(), false);
    await expect(rq.cancelarRequisicao(u.sol, id, "")).rejects.toThrow(/motivo/);
    await rq.cancelarRequisicao(u.sol, id, "Comprado por doação");
    expect((await rq.obterRequisicao(u.sol, id))!.historico.at(-1)).toMatchObject({ acao: "cancelar", motivo: "Comprado por doação" });
    const id2 = await rq.criarRequisicao(u.sol, entrada(), true);
    await rq.recusarRequisicao(u.delegado, id2, "Fora do orçamento do mês");
    expect((await rq.obterRequisicao(u.sol, id2))!.status).toBe("recusada");
    const grande = new File([new Uint8Array(3 * 1024 * 1024 + 1)], "x.pdf", { type: "application/pdf" });
    const id3 = await rq.criarRequisicao(u.sol, entrada(), false);
    await expect(rq.anexar(u.sol, id3, grande)).rejects.toThrow(/3 MB/);
    await expect(rq.anexar(u.sol, id3, new File([new Uint8Array([37, 80, 68, 70])], "orcamento.pdf", { type: "application/pdf" }))).rejects.toThrow(/Assinatura/);
    // Anexo preexistente para testar permissão de leitura sem exigir o antivírus na máquina de testes.
    await db.query("INSERT INTO cmp_requisicao_anexos(requisicao_id,nome,mime,tamanho,conteudo,enviado_por) VALUES($1,'orcamento.pdf','application/pdf',1,'x',$2)",[id3,u.sol.id]);
    expect((await rq.obterRequisicao(u.sol, id3))!.anexos.map((a) => a.nome)).toEqual(["orcamento.pdf"]);
    expect(await rq.lerAnexo(u.fin, id3, (await rq.obterRequisicao(u.sol, id3))!.anexos[0].id)).toBeNull();
  });
});
