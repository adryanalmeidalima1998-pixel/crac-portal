import { describe, expect, it } from "vitest";
import {
  prever,
  sugestoes,
  quantidade,
  type Dia,
  type Opcoes,
} from "@/lib/nutricao/previsao";
const o: Opcoes = { pessoas: [5, 0, 0, 0, 0], ajustes: {}, ausentes: [] };
const d: Dia = {
  data: "2027-01-02",
  menu: ["Arroz, feijão, queijo e banana", "Banana"],
  planos: [
    {
      id: 1,
      nome: "A",
      pratos: [
        {
          hora: "08:00",
          itens: [
            ["Arroz", "0,2 kg"],
            ["Banana", "2 unidades"],
          ],
        },
      ],
    },
  ],
};
const item = {
  id: "1",
  descricao: "Banana",
  unidade: "un",
  codigo: "B",
  cozinha: 1,
  almox: 2,
  pedido: 1,
};
describe("Previsão da cozinha", () => {
  it("substitui a porção coletiva e respeita dias sem plano e refeição pulada", () => {
    const r = prever([d, { ...d, planos: [] }], o);
    expect([r.refeicoes, r.especiais]).toEqual([10, 1]);
    expect(r.linhas.find((x) => x.nome === "Arroz")?.porDia).toEqual([
      600, 500,
    ]);
    expect(r.linhas.find((x) => x.nome === "Feijão")?.total).toBe(810);
    expect(r.linhas.find((x) => x.nome === "Banana")?.total).toBe(11);
    expect(quantidade(550, "g")).toBe("0,55 kg");
  });
  it("considera ausências e rejeita mais planos do que pessoas", () => {
    expect(
      prever([d], { ...o, ausentes: [1] }).linhas.find(
        (x) => x.nome === "Banana",
      )?.total,
    ).toBe(5);
    expect(() =>
      prever([{ ...d, planos: Array(6).fill(d.planos[0]) }], o),
    ).toThrow(/mais planos/);
  });
  it("desconta cozinha, almoxarifado e saldo a entregar uma única vez por item", () => {
    const op = { ...o, ajustes: { Maçã: { item: "1" } } };
    const r = prever([{ ...d, menu: ["Banana e maçã"] }], op);
    const s = sugestoes(r.linhas, [item], op);
    expect(s.compras).toHaveLength(1);
    expect(s.compras[0]).toMatchObject({
      necessidade: 10,
      transferir: 2,
      comprar: 6,
    });
  });
  it("exige rendimento antes de converter peso pronto em kg para compra", () => {
    const cat = [
      {
        ...item,
        descricao: "Arroz",
        unidade: "kg",
        cozinha: 0,
        almox: 0,
        pedido: 0,
      },
    ];
    const r = prever([d], o);
    const s = sugestoes(r.linhas, cat, o);
    expect(s.compras).toHaveLength(0);
    expect(s.itens.find((x) => x.nome === "Queijo")?.motivo).toBe(
      "Definir porção",
    );
    expect(s.itens.find((x) => x.nome === "Arroz")?.motivo).toBe(
      "Conferir rendimento",
    );
    expect(
      sugestoes(r.linhas, cat, { ...o, ajustes: { Arroz: { fator: 0.4 } } })
        .compras[0].comprar,
    ).toBe(0.24);
  });
  it("não associa por aproximação nem soma receita alternativa", () => {
    const r = prever([d], o);
    for (const cat of [
      [item, { ...item, id: "2" }],
      [{ ...item, descricao: "Banana verde" }],
      [{ ...item, unidade: "kg" }],
    ])
      expect(sugestoes(r.linhas, cat, o).compras).toHaveLength(0);
    expect(prever([{ ...d, menu: ["Banana ou maçã"] }], o).avisos).toEqual([
      "Banana ou maçã",
    ]);
  });
});
