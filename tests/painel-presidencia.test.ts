import { describe, expect, it } from "vitest";
import { financeiroDoPainel, mesDoPainel } from "@/lib/painel-presidencia";
import type { Movimento } from "@/lib/finance/gerencial";

const mov = (p: Partial<Movimento>): Movimento => ({
  estagio: "realizado", tipo: "despesa", origem_tipo: "lancamento", origem_id: "x", origem_numero: "x", descricao: "x",
  entidade_id: "e", centro_custo_id: "A", natureza_id: "N", competencia: "2027-01-01", data_fluxo: "2027-01-05", valor: 100, href: null, ...p,
});
const orc = (competencia: string, valor: number) => ({ centro_custo_id: "A", natureza_id: "N", competencia, valor });

describe("painel executivo da temporada vigente", () => {
  it("não confunde ausência de orçamento com orçamento zero e mantém a temporada anterior fora", () => {
    const f = financeiroDoPainel(2027, "2027-01", [orc("2026-01-01",50000)], [mov({ competencia: "2026-01-01", data_fluxo: "2026-01-05", valor: 4000 })], "2026-12-11");
    expect(f.meses.length).toBe(12);
    expect(f.selecao).toMatchObject({ orcado: null, saldo: null, comprometido: 0, realizado: 0 });
    expect(f.receitas).toBeNull();
    expect(f.despesas).toBeNull();
  });
  it("separa competência de caixa, compromissos de baixas e ignora pagamentos futuros no caixa", () => {
    const f = financeiroDoPainel(2027, "2027-01", [orc("2027-01-01",1000),orc("2027-02-01",0)], [
      mov({ estagio: "titulo_aberto", valor: 300 }),
      mov({ estagio: "pedido", valor: 200, data_fluxo: null }),
      mov({ valor: 100 }),
      mov({ competencia: "2026-12-01", valor: 70 }),
      mov({ tipo: "receita", valor: 500 }),
      mov({ tipo: "receita", valor: 900, data_fluxo: "2027-01-31" }),
    ], "2027-01-15");
    expect(f.selecao).toMatchObject({ orcado: 1000, comprometido: 500, realizado: 100, saldo: 400 });
    expect(f.receitas).toBe(500);
    expect(f.despesas).toBe(170);
    expect(f.meses[1]).toMatchObject({ orcado: 0, saldo: 0 });
    expect(f.meses[2].saldo).toBeNull();
  });
  it("rejeita meses inválidos, históricos ou repetidos no filtro da home", () => {
    for (const entrada of ["2026-12","2027-13",["2027-01","2027-02"],undefined]) expect(mesDoPainel(2027, entrada,"2027-01")).toBe("2027-01");
    expect(mesDoPainel(2027,"2027-08","2027-01")).toBe("2027-08");
  });
});
