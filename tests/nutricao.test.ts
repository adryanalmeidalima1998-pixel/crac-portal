import { describe, expect, it } from "vitest";
import { abastecimento, conferirProducao, converter, hidratacao, imc, necessidade } from "@/lib/nutricao/regras";
import { permite, podeArea } from "@/lib/permissoes";
import { modulosDo } from "@/lib/modulos";

describe("fichas: unidades e necessidade", () => {
  it("converte g para kg e ml para l; recusa unidades de grupos diferentes", () => {
    expect(converter(5000, "g", "kg")).toBe(5);
    expect(converter(250, "ml", "l")).toBe(0.25);
    expect(converter(3, "un", "un")).toBe(3);
    expect(() => converter(1, "l", "kg")).toThrow(/não converte/);
    expect(() => converter(1, "un", "kg")).toThrow();
  });
  it("necessidade = quantidade da ficha x porções / rendimento, arredondada para cima no milésimo", () => {
    expect(necessidade(5000, "g", "kg", 50, 60)).toBe(6);
    expect(necessidade(1, "kg", "kg", 3, 1)).toBe(0.334);
  });
});

describe("abastecimento: cozinha, almoxarifado, compra", () => {
  it("6 kg previstos, 4 na cozinha e 1 no almoxarifado: transferir 1 e comprar 1", () => {
    expect(abastecimento({ necessidade: 6, cozinha: 4, almoxarifado: 1 })).toMatchObject({ falta_cozinha: 2, transferir: 1, comprar: 1, situacao: "comprar" });
  });
  it("o que já está em requisição não é pedido de novo; cozinha suficiente não pede nada", () => {
    expect(abastecimento({ necessidade: 6, cozinha: 5, almoxarifado: 0, emCompra: 1 })).toMatchObject({ transferir: 0, em_compra: 1, comprar: 0, situacao: "aguardando_compra" });
    expect(abastecimento({ necessidade: 6, cozinha: 7, almoxarifado: 3 })).toMatchObject({ falta_cozinha: 0, transferir: 0, comprar: 0, situacao: "ok" });
    expect(abastecimento({ necessidade: 6, cozinha: 0, almoxarifado: 10 })).toMatchObject({ transferir: 6, comprar: 0, situacao: "transferir" });
    // Saldo negativo não vira crédito.
    expect(abastecimento({ necessidade: 1, cozinha: -2, almoxarifado: 0 })).toMatchObject({ falta_cozinha: 1, comprar: 1 });
  });
  it("consumo + perda não passam do saldo da cozinha", () => {
    expect(conferirProducao([{ item: "Arroz", consumo: 5.5, perda: 0.5, saldo: 6, unidade: "kg" }])).toBeNull();
    expect(conferirProducao([{ item: "Arroz", consumo: 5.5, perda: 0.6, saldo: 6, unidade: "kg" }])).toMatch(/passa do saldo/);
    expect(conferirProducao([{ item: "Arroz", consumo: 0, perda: 0, saldo: 6, unidade: "kg" }])).toMatch(/Informe o consumo/);
  });
});

describe("acompanhamento", () => {
  it("hidratação: perda %, sudorese e reposição", () => {
    expect(hidratacao({ peso_pre_kg: 80, peso_pos_kg: 79.4, ingestao_ml: 500, urina_ml: 0, duracao_min: 60 })).toMatchObject({ perda_pct: 0.8, taxa_sudorese_lh: 1.1, repor_ml: 900, faixa: "ok" });
    expect(hidratacao({ peso_pre_kg: 80, peso_pos_kg: 78.8, ingestao_ml: 0, urina_ml: 0, duracao_min: 60 }).faixa).toBe("atencao");
    expect(imc(78.4, 181)).toBe(23.9);
  });
});

describe("permissões da Nutrição", () => {
  it("a cozinha opera (ver, produção, pedir insumos) sem dados individuais nem departamento médico", () => {
    expect(permite("cozinha", "nut.nutricao", "producao")).toBe(true);
    for (const a of ["individual", "dispensar", "cardapio", "estornar", "configurar"] as const) expect(permite("cozinha", "nut.nutricao", a)).toBe(false);
    expect(podeArea("cozinha", "dm")).toBe(false);
    expect(permite("cozinha", "cmp.requisicoes", "solicitar")).toBe(true);
    const saude = modulosDo("cozinha").find((m) => m.id === "saude")!;
    const telas = saude.grupos.flatMap((g) => g.telas.map((t) => t.href));
    expect(telas).toEqual(["/nutricao/cardapios", "/nutricao/cozinha", "/nutricao/lotacao"]);
    expect(saude.inicio).toBe("/nutricao/cardapios");
  });
  it("dados individuais: nutrição, saúde e administrador; presidência e comissão não", () => {
    expect(["nutricao", "saude", "admin"].every((p) => permite(p as never, "nut.nutricao", "individual"))).toBe(true);
    expect(["presidencia", "comissao", "executivo", "financeiro", "cozinha"].some((p) => permite(p as never, "nut.nutricao", "individual"))).toBe(false);
    // Etapa 10: a comissão não vê mais o prontuário do DM nem a Nutrição; vê a disponibilidade e a Fisiologia (sem importar).
    expect(modulosDo("comissao").find((m) => m.id === "saude")!.grupos.flatMap((g) => g.telas.map((t) => t.href)))
      .toEqual(["/saude/disponibilidade", "/fisiologia", "/fisiologia/semanal", "/fisiologia/bem-estar", "/fisiologia/maturacao"]);
    expect(modulosDo("saude").find((m) => m.id === "saude")!.inicio).toBe("/dm");
  });
});
