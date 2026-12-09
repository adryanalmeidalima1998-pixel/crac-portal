import { describe, expect, it } from "vitest";
import { analisarMes, normalizarPosicao, serieTemporada, tipoPendencia, type ItemBase } from "@/lib/folha/indicadores";

const item = (p: Partial<ItemBase>): ItemBase => ({
  competencia: "2026-03", grupo: "Elenco", ordem: 1, nome: null, funcao: null, remuneracao: null, componentes: {},
  desconto: null, antecipacao: null, a_pagar: null, trct: null, multa_fgts: null, observacao: null, ...p,
});

const marco: ItemBase[] = [
  item({ ordem: 1, funcao: "Goleiro", remuneracao: 10000, componentes: { clt: 2000, moradia: 3000, imagem: 2000, postura: 3000 }, desconto: 500 }),
  item({ ordem: 2, funcao: "goleiro", remuneracao: 4000, componentes: { clt: 2000, assid_jogos: 2000 } }),
  item({ ordem: 3, funcao: "Volante", remuneracao: 20000, componentes: { clt: 5000, imagem: 15000 }, trct: 3000, multa_fgts: 1000 }),
  item({ ordem: 4, funcao: "Zagueiro", remuneracao: 2500 }),
  item({ ordem: 5, funcao: null, remuneracao: null }), // linha vazia não conta como pessoa
  item({ grupo: "Comissão técnica", ordem: 6, funcao: "Técnico", remuneracao: 15000, observacao: "FAZER CONTRATO RETROATIVO" }),
  item({ grupo: "Prestadores permanentes", ordem: 7, funcao: "Roupeiro", remuneracao: 2000, observacao: "DISPENSADA ** HOMOLOGAÇÃO DO ACORDO" }),
  item({ grupo: "Outras despesas", ordem: 8, nome: "Wanderley", funcao: "Aluguel", remuneracao: 1500 }),
  item({ grupo: "Outras despesas", ordem: 9, nome: "Guilherme", funcao: "Aluguel", remuneracao: 1000 }),
  item({ grupo: "Outras despesas", ordem: 10, nome: "ACORDOS TRABALHISTAS", funcao: "LIMITE", remuneracao: 50000, observacao: "REGISTRADO NA SAF" }),
];

describe("analisarMes", () => {
  const m = analisarMes("2026-03", marco, [{ competencia: "2026-03", descricao: "Patrocínio", valor: 80000 }]);

  it("soma custo por grupo e desconta os descontos", () => {
    expect(m.bruto).toBe(106000);
    expect(m.descontos).toBe(500);
    expect(m.custo).toBe(105500);
    expect(m.porGrupo.find((g) => g.grupo === "Elenco")).toMatchObject({ total: 36500, pessoas: 4 });
    expect(m.pessoas).toBe(6);
    expect(m.pessoal).toBe(53500);
    expect(m.saldo).toBe(80000 - 105500);
    expect(m.cobertura).toBeCloseTo(80000 / 105500);
    expect(m.rescisoes).toBe(4000);
  });

  it("calcula média, mediana, concentração e faixas do elenco", () => {
    expect(m.elenco.qtd).toBe(4);
    expect(m.elenco.media).toBe(9125);
    expect(m.elenco.mediana).toBe(7000);
    expect(m.elenco.maior).toBe(20000);
    expect(m.elenco.top5Pct).toBe(1);
    expect(m.elenco.faixas.map((f) => f.qtd)).toEqual([1, 1, 1, 0, 1]);
    expect(m.elenco.faixas.reduce((a, f) => a + f.total, 0)).toBe(36500);
  });

  it("junta posições escritas de jeitos diferentes", () => {
    expect(m.elenco.porPosicao[0]).toMatchObject({ posicao: "Volante", qtd: 1, total: 20000 });
    expect(m.elenco.porPosicao.find((p) => p.posicao === "Goleiro")).toMatchObject({ qtd: 2, total: 14000, media: 7000 });
  });

  it("separa fixo e variável e mostra o que não tem detalhamento", () => {
    expect(m.elenco.fixo).toBe(29000);
    expect(m.elenco.variavel).toBe(5000);
    expect(m.elenco.composicao.find((c) => c.chave === "nd")?.total).toBe(2500);
    expect(m.elenco.composicao.reduce((a, c) => a + c.total, 0)).toBe(36500);
  });

  it("agrupa outras despesas pelo tipo e usa o nome quando o tipo é só anotação", () => {
    expect(m.outrasPorTipo).toEqual([{ tipo: "ACORDOS TRABALHISTAS", total: 50000 }, { tipo: "Aluguel", total: 2500 }]);
  });

  it("classifica as pendências", () => {
    expect(m.pendencias).toHaveLength(3);
    expect(m.pendenciasPorTipo).toEqual([
      { tipo: "Contrato a formalizar", qtd: 1 }, { tipo: "Rescisão ou acordo", qtd: 1 }, { tipo: "Registro e vínculo", qtd: 1 },
    ]);
    expect(m.acoes).toBe(2); // registro é informativo
  });
});

describe("serieTemporada", () => {
  const abril = marco.map((x) => ({ ...x, competencia: "2026-04", remuneracao: x.ordem === 3 ? 25000 : x.remuneracao }));
  const s = serieTemporada([...marco, ...abril], [{ competencia: "2026-03", descricao: "Cota", valor: 200000 }]);

  it("calcula a variação mês a mês e por grupo", () => {
    expect(s.meses.map((m) => m.competencia)).toEqual(["2026-03", "2026-04"]);
    expect(s.meses[0].variacao).toBeNull();
    expect(s.meses[1].variacao).toBe(5000);
    expect(s.meses[1].variacaoPorGrupo.find((g) => g.grupo === "Elenco")?.delta).toBe(5000);
  });

  it("consolida o período", () => {
    expect(s.consolidado.custoTotal).toBe(216000);
    expect(s.consolidado.custoMedio).toBe(108000);
    expect(s.consolidado.projecaoAnual).toBe(1296000);
    expect(s.consolidado.maior?.competencia).toBe("2026-04");
    expect(s.consolidado.mesesComEntradas).toBe(1);
    expect(s.consolidado.mesesNoVermelho).toBe(0);
  });
});

describe("auxiliares", () => {
  it("normaliza posição", () => {
    expect(normalizarPosicao(" lateral   esquerdo ")).toBe("Lateral Esquerdo");
    expect(normalizarPosicao("")).toBe("Sem posição");
  });
  it("classifica anotações", () => {
    expect(tipoPendencia("salario pagar ao cuiaba")).toBe("Pagamento a acertar");
    expect(tipoPendencia("Ver quando entrou. Aguardar para combinar Acordo de Possível Rescisão.")).toBe("Rescisão ou acordo");
    expect(tipoPendencia("Começou em 22/05/2026")).toBe("Anotação");
  });
});
