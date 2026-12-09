import { describe, expect, it } from "vitest";
import { custoItem, lerMes, lerTemporada, mascarar, mesDaAba, PARAMETROS_PADRAO, resumoMes, totaisPlano } from "@/lib/folha/planilha";

// Planilha fictícia no mesmo formato das abas mensais do clube.
const marco: unknown[][] = [
  ["ELENCO SÉRIE D (PROJEÇÃO IDEAL)"],
  ["ATLETA", null, "POSIÇÃO", "ORIGEM", "CPF", "RG", "REMUNERAÇÃO", "CLT", "AUXÍLIO MORADIA", "DIREITO DE IMAGEM", "DESCONTO", "A PAGAR", "PIX", "FINAL DO CONTRATO"],
  [1, "Atleta Um", "Goleiro", null, "111.222.333-44", "1234567", 10000, 2000, 3000, 800, null, 10000, "111.222.333-44 (CPF)", "SERIE D"],
  [2, null, "Zagueiro", null, null, null, 6000, 2000, null, null, 500, 5500, null, null, "* Precisamos conversar (62) 99999-1234"],
  [3, null, "Meia", null, null, null, 4000],
  ["TOTAL", null, null, null, null, null, 20000],
  [4, null, null, null, null, null, 1500],
  [],
  ["PRESTADORES DE SERVIÇOS PERMANENTE"],
  ["NOME", null, "FUNÇÃO", "PIX", null, "REMUNERAÇÃO"],
  [10, null, "Cozinheira", "64999999999 Celular", null, 4000, "* Fazer contrato"],
  [11, null, "Roupeiro", null, null, 3500],
  ["TOTAL", null, null, null, null, 7500],
  ["COMISSÃO TÉCNICA"],
  ["NOME", null, "FUNÇÃO", "PIX", null, "REMUNERAÇÃO"],
  [20, null, "Técnico", null, null, 10000, 12750],
  [21, null, "Fisiologista"],
  ["TOTAL", null, null, null, null, 10000],
  ["OUTRAS DESPESAS MENSAIS"],
  ["NOME", null, "FUNÇÃO", "PIX", null, "REMUNERAÇÃO"],
  [30, "MAG Seguros", "Seguro Jogadores", null, null, 1044.74],
  [31, "Contabilidade", null, null, null, 2431.5],
  ["TOTAL", null, null, null, null, 3476.24],
  [null, null, null, null, "TOTAL MÊS", 40476.24],
  [null, null, null, null, "ENTRADAS", "Patrocinador A", 25000],
  [null, null, null, null, null, "RNV"],
  [null, null, null, null, null, "Cota CBF", 142000],
  [null, null, null, null, null, "SOMA", 167000],
];

describe("aba mensal", () => {
  const m = lerMes("MARÇO", marco)!;
  it("reconhece o mês pelo nome da aba", () => {
    expect(mesDaAba("MARÇO")).toBe(3);
    expect(mesDaAba("JANEIRO ")).toBe(1);
    expect(mesDaAba("TEMPORADA")).toBeNull();
    expect(mesDaAba("31.DEZ")).toBeNull();
  });
  it("separa os blocos e lê componentes", () => {
    expect(m.itens.filter((x) => x.grupo === "Elenco")).toHaveLength(4);
    const um = m.itens[0];
    expect(um).toMatchObject({ nome: "Atleta Um", funcao: "Goleiro", remuneracao: 10000, aPagar: 10000, contrato: "SERIE D" });
    expect(um.componentes).toEqual({ clt: 2000, moradia: 3000, imagem: 800 });
    expect(m.itens.find((x) => x.funcao === "Seguro Jogadores")).toMatchObject({ nome: "MAG Seguros", remuneracao: 1044.74, grupo: "Outras despesas" });
  });
  it("não lê CPF, PIX nem telefone", () => {
    const tudo = JSON.stringify(m);
    expect(tudo).not.toMatch(/111\.222|99999-1234|64999999999/);
    expect(m.itens[1].observacao).toBe("Precisamos conversar [telefone]");
  });
  it("guarda número de coluna sem título sem somar no custo", () => {
    const tecnico = m.itens.find((x) => x.funcao === "Técnico")!;
    expect(tecnico.remuneracao).toBe(10000);
    expect(tecnico.outros).toEqual({ "Coluna G": 12750 });
  });
  it("inclui a linha abaixo do total do elenco e confere os totais", () => {
    const r = resumoMes(m);
    expect(r.porGrupo[0]).toMatchObject({ grupo: "Elenco", pessoas: 4, remuneracao: 21500, descontos: 500 });
    expect(r.custo).toBe(21500 + 7500 + 10000 + 3476.24);
    expect(r.liquido).toBe(r.custo - 500);
    expect(m.entradas).toEqual([
      { linha: 25, descricao: "Patrocinador A", valor: 25000 },
      { linha: 27, descricao: "Cota CBF", valor: 142000 },
    ]);
    expect(m.totalPlanilha).toBe(40476.24);
    expect(m.avisos.some((a) => a.includes("abaixo do total"))).toBe(true);
    expect(m.avisos.some((a) => a.includes("o portal recalculou pelas linhas"))).toBe(false);
  });
  it("aponta total de bloco que deixa linhas de fora", () => {
    const errado = marco.map((r) => (r[0] === "TOTAL" && r[6] === 20000 ? ["TOTAL", null, null, null, null, null, 16000] : r));
    const m2 = lerMes("MARÇO", errado)!;
    expect(m2.avisos.find((a) => a.startsWith("Elenco: a fórmula de total"))).toMatch(/diferença de R\$\s4\.000,00/);
  });
});

describe("estudo da temporada", () => {
  const temporada: unknown[][] = [
    ["1) - PRESTADORES DE SERVIÇOS PERMANENTES"],
    ["FUNÇÃO", null, null, "SALÁRIO BRUTO", "FGTS (8%)", "13° PROP. (8,33%)", "FÉRIAS PROP. (11,11%)", "INSALUBRIDADE", "CUSTO EFETIVO", "QUANT", "TOTAL ESTIMADO (FOLHA)", "ESTUDO DE TERCEIRIZAÇÃO"],
    ["01", null, "JARDINEIRO", 2500, 200, 208.25, 277.75, 500, 3686, 2, 7372, 0.2, 1474.4, 8846.4, "* Todos os dias"],
    ["2) - COMISSÃO TÉCNICA"],
    ["FUNÇÃO", null, null, "SALÁRIO BRUTO", "FGTS (8%)", "13°", "FÉRIAS", "INSALUBRIDADE", "CUSTO EFETIVO", "QUANT", "TOTAL"],
    ["01", null, "TREINADOR", 32000, null, null, null, 3200, null, 1],
  ];
  it("calcula custo com encargos e temporada", () => {
    const p = lerTemporada(temporada)!;
    expect(p.itens.map((x) => [x.bloco, x.funcao, x.insalubridadePct, x.quantidade])).toEqual([
      ["Prestadores permanentes", "JARDINEIRO", 20, 2],
      ["Comissão técnica", "TREINADOR", 10, 1],
    ]);
    expect(custoItem(p.itens[0], PARAMETROS_PADRAO)).toEqual({ salario: 5000, comEncargos: 7372 });
    const t = totaisPlano(p.itens, PARAMETROS_PADRAO);
    expect(t.com.comEncargos).toBe(43980.8);
    expect(t.temporada.comissao).toBe(439808);
  });
});

it("mascara documentos em texto livre", () => {
  expect(mascarar("PIX 151.816.597-48-CPF")).toBe("PIX [documento]-CPF");
  expect(mascarar("ligar (64) 98130-2078")).toBe("ligar [telefone]");
});
