import { describe, expect, it } from "vitest";
import { acharCabecalho, converter, lerData, lerSituacao, lerTipo, lerValor, resumo, sugerirMapeamento } from "@/lib/finance/importacao";

describe("lerValor", () => {
  it.each([
    ["R$ 1.234,56", 1234.56],
    ["1.234,56", 1234.56],
    ["1,234.56", 1234.56],
    ["1234.5", 1234.5],
    ["(1.234,56)", -1234.56],
    ["-R$ 50,00", -50],
    ["50,00-", -50],
    ["50,00 D", -50],
    ["50,00 C", 50],
    ["1.000", 1000],
    ["1.000.000", 1000000],
    ["12,5", 12.5],
    [1500.456, 1500.46],
    ["", null],
    ["abc", null],
  ])("%s -> %s", (entrada, esperado) => {
    expect(lerValor(entrada)).toBe(esperado);
  });
});

describe("lerData", () => {
  it("aceita formatos comuns", () => {
    expect(lerData("05/03/2026")).toBe("2026-03-05");
    expect(lerData("5/3/26")).toBe("2026-03-05");
    expect(lerData("2026-03-05")).toBe("2026-03-05");
    expect(lerData("03/2026")).toBe("2026-03-01");
    expect(lerData("mar/2026")).toBe("2026-03-01");
    expect(lerData("Março 2026")).toBe("2026-03-01");
    expect(lerData(46086)).toBe("2026-03-05");
    expect(lerData(new Date(Date.UTC(2026, 2, 5)))).toBe("2026-03-05");
  });
  it("recusa datas impossíveis", () => {
    expect(lerData("31/02/2026")).toBeNull();
    expect(lerData("texto")).toBeNull();
    expect(lerData(12)).toBeNull();
  });
});

describe("tipo e situação", () => {
  it("entende os rótulos usuais", () => {
    expect(lerTipo("Receita")).toBe("receita");
    expect(lerTipo("C")).toBe("receita");
    expect(lerTipo("Saída")).toBe("despesa");
    expect(lerTipo("D")).toBe("despesa");
    expect(lerSituacao("PAGO")).toBe("realizado");
    expect(lerSituacao("Recebido")).toBe("realizado");
    expect(lerSituacao("Em aberto")).toBe("previsto");
    expect(lerSituacao("Não pago")).toBe("previsto");
    expect(lerSituacao("Cancelado")).toBe("cancelado");
  });
});

describe("planilha de contas a pagar", () => {
  const planilha = [
    ["CRAC - CONTAS A PAGAR DEZEMBRO", null, null, null, null, null],
    [null, null, null, null, null, null],
    ["Vencimento", "Fornecedor", "Descrição", "Categoria", "Valor", "Status"],
    ["05/12/2026", "Hotel Catalão", "Hospedagem elenco", "Viagens", "R$ 3.200,00", "Pago"],
    ["10/12/2026", "Energia GO", "Conta de luz CT", "Utilidades", "845,30", "Em aberto"],
    ["15/12/2026", null, "Folha comissão técnica", "Folha", "28.500,00", ""],
    [null, null, "TOTAL", null, "32.545,30", null],
  ];

  it("acha o cabeçalho e o mapeamento", () => {
    const h = acharCabecalho(planilha);
    expect(h).toBe(2);
    const m = sugerirMapeamento(planilha[h]);
    expect(m.colunas).toMatchObject({ vencimento: 0, contraparte: 1, descricao: 2, categoria: 3, valor: 4, situacao: 5 });
  });

  it("converte com tipo despesa e respeita a situação", () => {
    const m = { ...sugerirMapeamento(planilha[2]), tipoPadrao: "despesa" as const, situacaoPadrao: "previsto" as const };
    const r = converter(planilha, 2, m);
    expect(r.erros).toEqual([]);
    expect(r.ignoradas).toEqual([{ linha: 7, motivo: "Linha de total ou saldo" }]);
    expect(r.lancamentos).toHaveLength(3);
    const [hotel, luz, folha] = r.lancamentos;
    expect(hotel).toMatchObject({ tipo: "despesa", valor: 3200, situacao: "realizado", pagamento: "2026-12-05", contraparte: "Hotel Catalão" });
    expect(luz).toMatchObject({ situacao: "previsto", pagamento: null, vencimento: "2026-12-10" });
    expect(folha).toMatchObject({ situacao: "previsto", valor: 28500, linha: 6 });
    expect(resumo(r.lancamentos)).toMatchObject({ total: 3, despesas: 32545.3, receitas: 0 });
  });
});

describe("extrato com entrada e saída", () => {
  const extrato = [
    ["Data", "Histórico", "Entrada", "Saída", "Saldo"],
    ["01/11/2026", "Saldo anterior", null, null, "10.000,00"],
    ["03/11/2026", "Patrocínio Supermercado X", "15.000,00", null, "25.000,00"],
    ["04/11/2026", "Pagamento arbitragem", null, "2.100,00", "22.900,00"],
    ["04/11/2026", "Erro", "10,00", "5,00", "22.905,00"],
  ];
  it("gera receita e despesa realizadas e ignora saldo", () => {
    const m = sugerirMapeamento(extrato[0]);
    expect(m.colunas).toMatchObject({ data: 0, descricao: 1, entrada: 2, saida: 3 });
    const r = converter(extrato, 0, m);
    expect(r.lancamentos.map((l) => [l.tipo, l.valor, l.situacao, l.pagamento])).toEqual([
      ["receita", 15000, "realizado", "2026-11-03"],
      ["despesa", 2100, "realizado", "2026-11-04"],
    ]);
    expect(r.ignoradas[0].motivo).toBe("Linha de total ou saldo");
    expect(r.erros).toEqual([{ linha: 5, motivo: "Entrada e saída preenchidas na mesma linha" }]);
  });
});

describe("livro caixa com valor com sinal", () => {
  it("usa o sinal para o tipo", () => {
    const p = [
      ["Data", "Descrição", "Valor"],
      ["10/10/2026", "Bilheteria", "4.500,00"],
      ["11/10/2026", "Material esportivo", "-1.250,00"],
      ["12/10/2026", "Sem valor", ""],
      ["xx", "Data ruim", "10,00"],
    ];
    const r = converter(p, 0, sugerirMapeamento(p[0]));
    expect(r.lancamentos.map((l) => [l.tipo, l.valor])).toEqual([
      ["receita", 4500],
      ["despesa", 1250],
    ]);
    expect(r.ignoradas).toEqual([{ linha: 4, motivo: "Sem valor" }]);
    expect(r.erros).toEqual([{ linha: 5, motivo: "Sem data válida" }]);
  });
});
