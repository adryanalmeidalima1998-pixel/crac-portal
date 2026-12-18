import { describe, expect, it } from "vitest";
import {
  apurarPedido, brutoItem, centavos, conferirCotacoes, conferirDireto, conferirSaldo, distribuir, podeExecutarPedido, statusCompraItem, type ParametrosCompra,
} from "@/lib/compras/pedidos";
import type { Alcada } from "@/lib/compras/requisicoes";
import { modulosDo } from "@/lib/modulos";

const um = (centro = "cc-a") => [{ centro_custo_id: centro, percentual: 100 }];

describe("dinheiro exato", () => {
  it("multiplica sem erro de ponto flutuante", () => {
    expect(brutoItem(3, 0.1)).toBe(30);
    expect(brutoItem(0.3, 3)).toBe(90);
    expect(brutoItem(1.005, 100)).toBe(10050);
    expect(brutoItem(7, 12.3456)).toBe(8642); // 86,4192 -> 86,42
    expect(brutoItem(1, 0.005)).toBe(1); // meio centavo arredonda para cima
    expect(centavos(19.99)).toBe(1999);
    expect(centavos(1.005)).toBe(101);
  });
  it("distribui sem sobrar nem faltar centavo", () => {
    expect(distribuir(100, [1, 1, 1])).toEqual([34, 33, 33]);
    expect(distribuir(1, [5000, 5000])).toEqual([1, 0]);
    expect(distribuir(1000, [0, 3, 0])).toEqual([0, 1000, 0]);
    const p = distribuir(123457, [3333, 3333, 3334]);
    expect(p.reduce((a, b) => a + b, 0)).toBe(123457);
  });
  it("apura itens, descontos, frete e rateio fechando no total", () => {
    const r = apurarPedido([
      { quantidade: 3, valor_unitario: 33.333, desconto: 0.99, rateio: [{ centro_custo_id: "a", percentual: 33.33 }, { centro_custo_id: "b", percentual: 33.33 }, { centro_custo_id: "c", percentual: 33.34 }] },
      { quantidade: 2.5, valor_unitario: 10, desconto: 0, rateio: um("b") },
    ], 17.35, 5);
    if (!r.ok) throw new Error(r.erro);
    const a = r.a;
    expect(a.subtotal).toBe(10000 + 2500); // 3 x 33,333 = 99,999 -> R$ 100,00
    expect(a.desconto_itens).toBe(99);
    expect(a.total).toBe(12500 - 99 - 500 + 1735);
    expect(a.itens.reduce((s, i) => s + i.total, 0)).toBe(a.total);
    expect(a.itens.reduce((s, i) => s + i.frete, 0)).toBe(1735);
    expect(a.itens.reduce((s, i) => s + i.desconto_geral, 0)).toBe(500);
    for (const i of a.itens) expect(i.rateio.reduce((s, x) => s + x.valor, 0)).toBe(i.total);
  });
  it("recusa rateio que não soma 100%, desconto maior que o item e desconto geral maior que os itens", () => {
    expect(apurarPedido([{ quantidade: 1, valor_unitario: 10, desconto: 0, rateio: [{ centro_custo_id: "a", percentual: 60 }, { centro_custo_id: "b", percentual: 30 }] }], 0, 0)).toMatchObject({ ok: false, erro: expect.stringMatching(/100%/) });
    expect(apurarPedido([{ quantidade: 1, valor_unitario: 10, desconto: 10.01, rateio: um() }], 0, 0)).toMatchObject({ ok: false });
    expect(apurarPedido([{ quantidade: 1, valor_unitario: 10, desconto: 0, rateio: um() }], 0, 10.01)).toMatchObject({ ok: false });
    expect(apurarPedido([{ quantidade: 1, valor_unitario: 10, desconto: 0, rateio: [{ centro_custo_id: "a", percentual: 50 }, { centro_custo_id: "a", percentual: 50 }] }], 0, 0)).toMatchObject({ ok: false, erro: expect.stringMatching(/repetido/) });
  });
});

describe("regras do clube", () => {
  const p: ParametrosCompra = { cotacoes_minimas: 3, cotacao_a_partir_de: 1000, pedido_direto_permitido: true, pedido_direto_limite: 2000 };
  const cot = (f: string, v: number, e = false) => ({ fornecedor_id: f, valor_total: v, escolhida: e });
  it("cotação: mínimo pelo valor, escolhida do fornecedor do pedido, justificativa", () => {
    expect(conferirCotacoes(p, 99_999, "f1", [], null)).toBeNull();
    expect(conferirCotacoes(p, 100_000, "f1", [cot("f1", 1000, true)], "menor preço")).toMatch(/3 cotações/);
    const tres = [cot("f1", 1000, true), cot("f2", 1100), cot("f3", 1200)];
    expect(conferirCotacoes(p, 100_000, "f1", tres, null)).toMatch(/justificativa/);
    expect(conferirCotacoes(p, 100_000, "f1", tres, "menor preço e prazo")).toBeNull();
    expect(conferirCotacoes(p, 100_000, "f2", tres, "menor preço e prazo")).toMatch(/fornecedor do pedido/);
    const maisCara = [cot("f1", 1000), cot("f2", 1100, true), cot("f3", 1200)];
    expect(conferirCotacoes({ ...p, cotacoes_minimas: 0 }, 110_000, "f2", maisCara, null)).toMatch(/menor valor/);
    expect(conferirCotacoes(p, 100_000, "f1", [cot("f1", 1, true), cot("f1", 2)], "x")).toMatch(/uma vez/);
  });
  it("pedido direto: permitido até o limite, com justificativa", () => {
    expect(conferirDireto(p, 200_000, "Reposição urgente do DM")).toBeNull();
    expect(conferirDireto(p, 200_001, "Reposição urgente do DM")).toMatch(/até/);
    expect(conferirDireto(p, 100, "curta")).toMatch(/justificativa/);
    expect(conferirDireto({ ...p, pedido_direto_permitido: false }, 100, "Reposição urgente do DM")).toMatch(/não permite/);
    expect(conferirDireto({ ...p, pedido_direto_limite: null }, 1e9, "Reposição urgente do DM")).toBeNull();
  });
  it("saldo autorizado da requisição", () => {
    expect(conferirSaldo([{ rotulo: "RC-1 item 1", autorizado: 20, em_outros: 12, neste: 8 }])).toBeNull();
    expect(conferirSaldo([{ rotulo: "RC-1 item 1", autorizado: 20, em_outros: 12, neste: 8.001 }])).toMatch(/Saldo para este pedido: 8/);
    expect(conferirSaldo([{ rotulo: "RC-1 item 1", autorizado: 0.3, em_outros: 0.1, neste: 0.2 }])).toBeNull();
  });
  it("situação de compra do item", () => {
    expect(statusCompraItem(20, 0, 0)).toBe("pendente");
    expect(statusCompraItem(20, 12, 0)).toBe("em_cotacao");
    expect(statusCompraItem(20, 20, 12)).toBe("em_cotacao");
    expect(statusCompraItem(20, 20, 20)).toBe("comprado");
  });
});

describe("quem decide o pedido", () => {
  const alc: Alcada[] = [
    { perfil: "administrativo", usuario_id: null, valor_maximo: 10000, centro_custo_id: null, ativo: true },
    { perfil: "presidencia", usuario_id: null, valor_maximo: null, centro_custo_id: null, ativo: true },
  ];
  const ctx = (x = {}) => ({ status: "aguardando_aprovacao" as const, criado_por: "u-comp", total: 500_000, centros: ["a"], recebimento: "pendente" as const, ...x });
  it("alçada e sem autoaprovação", () => {
    expect(podeExecutarPedido("aprovar", { id: "u-exec", perfil: "administrativo" }, ctx(), alc, false).ok).toBe(true);
    expect(podeExecutarPedido("aprovar", { id: "u-exec", perfil: "administrativo" }, ctx({ total: 1_000_001 }), alc, false).ok).toBe(false);
    expect(podeExecutarPedido("aprovar", { id: "u-fin", perfil: "financeiro" }, ctx(), alc, false)).toMatchObject({ ok: false, motivo: expect.stringMatching(/alçada/) });
    expect(podeExecutarPedido("aprovar", { id: "u-pres", perfil: "presidencia" }, ctx({ criado_por: "u-pres" }), alc, true)).toMatchObject({ ok: false, motivo: expect.stringMatching(/montou/) });
  });
  it("Compras edita e envia; aprovado só a presidência cancela; com recebimento ninguém cancela", () => {
    expect(podeExecutarPedido("editar", { id: "u-comp", perfil: "compras" }, ctx({ status: "rascunho" }), alc, true).ok).toBe(true);
    expect(podeExecutarPedido("editar", { id: "u-comp", perfil: "compras" }, ctx({ status: "aprovado" }), alc, true).ok).toBe(false);
    expect(podeExecutarPedido("marcar_envio", { id: "u-comp", perfil: "compras" }, ctx({ status: "aprovado" }), alc, true).ok).toBe(true);
    expect(podeExecutarPedido("cancelar", { id: "u-comp", perfil: "compras" }, ctx({ status: "aprovado" }), alc, true).ok).toBe(false);
    expect(podeExecutarPedido("cancelar", { id: "u-pres", perfil: "presidencia" }, ctx({ status: "enviado" }), alc, true).ok).toBe(true);
    expect(podeExecutarPedido("cancelar", { id: "u-pres", perfil: "presidencia" }, ctx({ status: "enviado", recebimento: "parcial" }), alc, true).ok).toBe(false);
  });
  it("menu: Compras vê pedidos e necessidades; financeiro acompanha; saúde não", () => {
    const telas = (p: Parameters<typeof modulosDo>[0]) => modulosDo(p).find((m) => m.id === "compras")?.grupos.flatMap((g) => g.telas.map((t) => t.href)) ?? [];
    expect(telas("compras")).toEqual(expect.arrayContaining(["/compras/pedidos", "/compras/necessidades", "/compras/pedidos/novo"]));
    expect(telas("financeiro")).toContain("/compras/pedidos");
    expect(telas("financeiro")).not.toContain("/compras/pedidos/novo");
    expect(telas("saude").some((h) => h.startsWith("/compras/pedidos"))).toBe(false);
  });
});
