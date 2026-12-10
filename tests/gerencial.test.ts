import { describe, expect, it } from "vitest";
import { compararOrcamento, fluxoMensal, lerCsvExtrato, lerOfx, ratear, sugerirConciliacao, type Movimento } from "@/lib/finance/gerencial";
import { permite } from "@/lib/permissoes";

const mov = (p: Partial<Movimento>): Movimento => ({
  estagio: "realizado", tipo: "despesa", origem_tipo: "lancamento", origem_id: "x", origem_numero: "x", descricao: "x",
  entidade_id: "e", centro_custo_id: "A", natureza_id: "N", competencia: "2026-12-01", data_fluxo: "2026-12-05", valor: 100, href: null, ...p,
});

describe("rateio sem perder centavo", () => {
  it("reparte e fecha a soma", () => {
    expect(ratear(100, [{ chave: "a", peso: 1 }, { chave: "b", peso: 1 }, { chave: "c", peso: 1 }])).toEqual([{ chave: "a", valor: 33.34 }, { chave: "b", valor: 33.33 }, { chave: "c", valor: 33.33 }]);
    expect(ratear(303, [{ chave: "a", peso: 540 }, { chave: "b", peso: 360 }])).toEqual([{ chave: "a", valor: 181.8 }, { chave: "b", valor: 121.2 }]);
    expect(ratear(10, [])).toEqual([]);
  });
});

describe("orçamento e fluxo", () => {
  it("soma estágios por linha e calcula saldo e uso", () => {
    const [l] = compararOrcamento([{ centro_custo_id: "A", natureza_id: "N", competencia: "2026-12-01", valor: 1000 }],
      [mov({ estagio: "pedido", valor: 200 }), mov({ estagio: "titulo_aberto", valor: 300 }), mov({ valor: 100 }), mov({ tipo: "receita", valor: 999 })],
      (x) => `${x.centro_custo_id}|${x.natureza_id}`);
    expect(l).toMatchObject({ orcado: 1000, pedido: 200, titulo_aberto: 300, realizado: 100, comprometido: 500, total: 600, saldo: 400, uso_pct: 60 });
  });
  it("vencido entra no mês atual; pedido sem data não entra no fluxo", () => {
    const f = fluxoMensal([
      mov({ estagio: "titulo_aberto", data_fluxo: "2026-11-02", valor: 50 }), mov({ estagio: "titulo_aberto", data_fluxo: "2027-01-02", valor: 70 }),
      mov({ estagio: "pedido", data_fluxo: null, valor: 999 }), mov({ tipo: "receita", data_fluxo: "2026-11-20", valor: 500 }),
    ], ["2026-11", "2026-12", "2027-01"], "2026-12-10", 1000);
    expect(f.map((m) => [m.mes, m.saidas_prev, m.vencido_pagar, m.entradas_real, m.saldo_projetado])).toEqual([
      ["2026-11", 0, 0, 500, 1500], ["2026-12", 50, 50, 0, 1450], ["2027-01", 70, 0, 0, 1380]]);
  });
});

describe("extrato", () => {
  it("lê OFX SGML", () => {
    const ofx = "OFXHEADER:100\n<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKTRANLIST>\n<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261221120000[-3:BRT]<TRNAMT>-303.00<FITID>A1<MEMO>PIX ENVIADO\n</STMTTRN><STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261015<TRNAMT>10000.00<FITID>A2<NAME>TED\n</STMTTRN></BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>";
    expect(lerOfx(ofx)).toEqual([
      { data: "2026-12-21", valor: -303, descricao: "PIX ENVIADO", identificador: "A1" }, { data: "2026-10-15", valor: 10000, descricao: "TED", identificador: "A2" }]);
    expect(lerOfx("qualquer")).toEqual({ erro: expect.stringMatching(/OFX/) });
  });
  it("lê CSV brasileiro e diferencia linhas iguais no mesmo dia", () => {
    const r = lerCsvExtrato("Data;Descrição;Valor\n01/12/2026;Tarifa;-10,50\n01/12/2026;Tarifa;-10,50\n2026-12-02;Crédito;1.234,56\nlixo;;");
    expect(Array.isArray(r) && r.map((x) => [x.data, x.valor, x.identificador.endsWith("#2")])).toEqual([["2026-12-01", -10.5, false], ["2026-12-01", -10.5, true], ["2026-12-02", 1234.56, false]]);
    expect(lerCsvExtrato("a;b\n1;2")).toEqual({ erro: expect.stringMatching(/Data e Valor/) });
  });
  it("sugestão automática só com candidato único", () => {
    const lanc = [{ id: "L1", data: "2026-12-20", valor: 303, tipo: "despesa" as const }, { id: "L2", data: "2026-12-20", valor: 50, tipo: "despesa" as const }, { id: "L3", data: "2026-12-21", valor: 50, tipo: "despesa" as const }];
    expect(sugerirConciliacao([{ id: "E1", data: "2026-12-22", valor: -303 }, { id: "E2", data: "2026-12-20", valor: -50 }, { id: "E3", data: "2026-12-30", valor: -303 }], lanc))
      .toEqual([{ linha: "E1", lancamento: "L1" }]);
  });
});

describe("permissões do gerencial", () => {
  it("presidência orça; financeiro concilia; executivo e compras não veem", () => {
    expect([permite("presidencia", "fin.gerencial", "orcar"), permite("financeiro", "fin.gerencial", "orcar"), permite("financeiro", "fin.gerencial", "conciliar")]).toEqual([true, false, true]);
    expect([permite("executivo", "fin.gerencial", "ver"), permite("compras", "fin.gerencial", "ver"), permite("comissao", "fin.gerencial", "ver")]).toEqual([false, false, false]);
  });
});
