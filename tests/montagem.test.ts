import { describe, expect, it } from "vitest";
import { conferirVagas, ORDEM_BASE, POSICOES, proximaVaga, resumir, type Vaga } from "@/lib/futebol/montagem";
import { permite } from "@/lib/permissoes";

// Planilha "Montagem de elenco" (dez/2026): só salários.
const PLANILHA: [string, number[]][] = [["GOL", [15000, 12000, 7000]], ["LD", [8000, 5000]], ["ZD", [10000, 8000]], ["ZE", [5000, 0]], ["LE", [8000, 5000]],
  ["VOL1", [12000, 8000]], ["VOL2", [10000, 8000]], ["ED", [15000, 10000]], ["MEI", [15000, 10000]], ["EE", [12000, 8000]], ["CA", [20000, 15000]]];
const vagas: Vaga[] = PLANILHA.flatMap(([pos, vs]) => vs.map((salario, i) => ({ posicao: pos as Vaga["posicao"], papel: (["titular", "reserva", "terceiro"] as const)[i], ordem: i + 1, salario, moradia: 0, comissao: 0 })));

describe("montagem do elenco", () => {
  it("reproduz os totais da planilha e completa o que ela não somava", () => {
    const r = resumir(vagas);
    expect(r.total).toBe(226000);
    expect(r.atletas).toBe(23);
    expect(r.semValor).toBe(1); // reserva do zagueiro canhoto
    expect(r.titulares).toBe(130000);
    expect(Object.fromEntries(r.porPosicao.map((p) => [p.id, p.total]))).toEqual({ GOL: 34000, LD: 13000, ZD: 18000, ZE: 5000, LE: 13000, VOL1: 20000, VOL2: 18000, ED: 25000, MEI: 25000, EE: 20000, CA: 35000 });
    // Os quatro setores que a planilha somava, e os que faltavam.
    expect(Object.fromEntries(r.porSetor.map((s) => [s.setor, s.total]))).toEqual({ Goleiros: 34000, Laterais: 26000, Zagueiros: 23000, Volantes: 38000, Meia: 25000, Extremas: 45000, Centroavante: 35000 });
    expect(r.porSetor.reduce((a, s) => a + s.total, 0)).toBe(r.total);
    expect(r.media).toBeCloseTo(226000 / 22, 2);
  });
  it("base fica fora do total; moradia e comissão somam na vaga", () => {
    const r = resumir([...vagas.map((v) => (v.posicao === "GOL" && v.ordem === 1 ? { ...v, moradia: 2000.5, comissao: 1000 } : v)),
      { posicao: "CA", papel: "base", ordem: ORDEM_BASE, salario: 1500, moradia: 0, comissao: 0 }]);
    expect(r.total).toBe(229000.5);
    expect(r.base).toEqual({ total: 1500, atletas: 1 });
  });
  it("nova vaga segue titular, reserva, terceiro; validação pede titular em toda posição", () => {
    expect(proximaVaga(vagas, "GOL")).toEqual({ papel: "reserva", ordem: 4 });
    expect(proximaVaga(vagas, "CA")).toEqual({ papel: "terceiro", ordem: 3 });
    expect(proximaVaga([], "CA")).toEqual({ papel: "titular", ordem: 1 });
    expect(conferirVagas(vagas)).toBeNull();
    expect(conferirVagas(vagas.filter((v) => !(v.posicao === "MEI" && v.papel === "titular")))).toMatch(/Meia: falta a vaga de titular/);
    expect(conferirVagas([...vagas, { ...vagas[0] }])).toMatch(/repetida/);
    expect(conferirVagas(vagas.map((v, i) => (i === 0 ? { ...v, salario: -1 } : v)))).toMatch(/inválido/);
    expect(POSICOES).toHaveLength(11);
  });
  it("executivo e administrador editam; presidência consulta; comissão técnica e financeiro não veem", () => {
    expect((["admin", "executivo", "presidencia", "comissao", "financeiro"] as const).map((p) => [permite(p, "fut.futebol", "montagem"), permite(p, "fut.futebol", "ver_montagem")]))
      .toEqual([[true, true], [true, true], [false, true], [false, false], [false, false]]);
  });
});
