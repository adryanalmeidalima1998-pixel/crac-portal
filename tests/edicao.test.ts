import { describe, expect, it } from "vitest";
import { calcularLinha, diferencaComposicao, proximoMes, type LinhaEntrada } from "@/lib/folha/edicao";

const base: LinhaEntrada = {
  grupo: "Elenco", funcao: "Zagueiro", nome: "", remuneracao: "", desconto: "", antecipacao: "", a_pagar: "",
  trct: "", multa_fgts: "", contrato: "", observacao: "", componentes: {},
};

describe("calcularLinha", () => {
  it("usa a soma da composição quando a remuneração fica em branco", () => {
    const r = calcularLinha({ ...base, componentes: { clt: "1.844,32", moradia: "4.000", imagem: "800,00" } });
    expect(r.ok && r.linha.remuneracao).toBe(6644.32);
    expect(r.ok && r.linha.calculado).toContain("remuneracao");
    expect(r.ok && r.linha.componentes).toEqual({ clt: 1844.32, moradia: 4000, imagem: 800 });
    expect(r.ok && r.linha.diferencaComposicao).toBe(0);
  });

  it("mantém a remuneração informada e registra a diferença das partes", () => {
    const r = calcularLinha({ ...base, remuneracao: "17.000", componentes: { clt: "1.844,32", moradia: "15.000" } });
    expect(r.ok && r.linha.remuneracao).toBe(17000);
    expect(r.ok && r.linha.diferencaComposicao).toBe(155.68);
  });

  it("calcula o a pagar quando fica em branco", () => {
    const r = calcularLinha({ ...base, remuneracao: "17.000", desconto: "500", antecipacao: "7.000" });
    expect(r.ok && r.linha.aPagar).toBe(9500);
    expect(r.ok && r.linha.calculado).toEqual(["aPagar"]);
  });

  it("respeita o a pagar informado", () => {
    const r = calcularLinha({ ...base, remuneracao: "17000", a_pagar: "8.000" });
    expect(r.ok && r.linha.aPagar).toBe(8000);
    expect(r.ok && r.linha.calculado).toEqual([]);
  });

  it("recusa entradas inválidas", () => {
    expect(calcularLinha({ ...base, funcao: "" })).toEqual({ ok: false, erro: "Informe a função ou o nome." });
    expect(calcularLinha({ ...base })).toMatchObject({ ok: false });
    expect(calcularLinha({ ...base, remuneracao: "abc" })).toMatchObject({ ok: false, erro: 'Valor inválido em "Remuneração".' });
    expect(calcularLinha({ ...base, remuneracao: "-10" })).toMatchObject({ ok: false });
    expect(calcularLinha({ ...base, remuneracao: "1000", desconto: "800", antecipacao: "300" })).toMatchObject({ ok: false });
    expect(calcularLinha({ ...base, grupo: "Diretoria", remuneracao: "1000" })).toMatchObject({ ok: false });
  });

  it("aceita linha só de rescisão", () => {
    const r = calcularLinha({ ...base, trct: "5.596,96", multa_fgts: "2.372,25" });
    expect(r.ok && r.linha.remuneracao).toBeNull();
    expect(r.ok && r.linha.aPagar).toBeNull();
  });
});

describe("proximoMes", () => {
  it("vira o ano", () => {
    expect(proximoMes("2026-08")).toBe("2026-09");
    expect(proximoMes("2026-12")).toBe("2027-01");
  });
});

describe("diferencaComposicao", () => {
  it("compara remuneração e partes", () => {
    expect(diferencaComposicao(8000, { clt: 1844.32, moradia: 6000 })).toBe(155.68);
    expect(diferencaComposicao(8000, {})).toBe(0);
    expect(diferencaComposicao(null, { clt: 10 })).toBe(0);
  });
});
