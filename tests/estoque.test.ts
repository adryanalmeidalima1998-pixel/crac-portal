import { describe, expect, it } from "vitest";
import {
  conferirDestino, conferirDisponivel, conferirLoteValidade, conferirRecebimento, normalizarDocumento, podeEstornarMovimento, qtdEstoque, saldoAReceber,
  statusRecebimento, tipoEstorno,
} from "@/lib/estoque/regras";
import { modulosDo } from "@/lib/modulos";
import { permite } from "@/lib/permissoes";

describe("regras de estoque", () => {
  it("baixa só do disponível, em milésimos", () => {
    expect(conferirDisponivel(15, 100)).toBeNull();
    expect(conferirDisponivel(0.3, 0.3)).toBeNull();
    expect(conferirDisponivel(50.001, 50, "un")).toMatch(/há 50 un/);
    expect(conferirDisponivel(0, 10)).toMatch(/maior que zero/);
  });
  it("lote e validade conforme o cadastro; entrada vencida bloqueada", () => {
    const ambos = { controla_lote: true, controla_validade: true };
    expect(conferirLoteValidade(ambos, null, "2030-01-01", "2026-12-09", true)).toMatch(/lote/);
    expect(conferirLoteValidade(ambos, "L1", null, "2026-12-09", true)).toMatch(/validade/);
    expect(conferirLoteValidade(ambos, "L1", "2026-12-08", "2026-12-09", true)).toMatch(/vencida/);
    expect(conferirLoteValidade(ambos, "L1", "2026-12-09", "2026-12-09", true)).toBeNull();
    expect(conferirLoteValidade({ controla_lote: false, controla_validade: false }, null, null, "2026-12-09", true)).toBeNull();
  });
  it("destino da baixa", () => {
    expect(conferirDestino({ destino_tipo: "setor", centro_custo_id: null, requisicao_id: null, descricao: null })).toMatch(/setor/);
    expect(conferirDestino({ destino_tipo: "dispensacao", centro_custo_id: null, requisicao_id: null, descricao: "Atleta 9" })).toBeNull();
    expect(conferirDestino({ destino_tipo: "requisicao", centro_custo_id: null, requisicao_id: "r", descricao: null })).toBeNull();
  });
  it("estorno: oposto do original, uma vez só, recebimento pelo pedido", () => {
    expect(tipoEstorno("saida")).toBe("ajuste_entrada");
    expect(tipoEstorno("entrada")).toBe("ajuste_saida");
    expect(podeEstornarMovimento({ origem_tipo: "baixa", estorno_de: null, estornado: false })).toBeNull();
    expect(podeEstornarMovimento({ origem_tipo: "baixa", estorno_de: null, estornado: true })).toMatch(/já foi/);
    expect(podeEstornarMovimento({ origem_tipo: "estorno", estorno_de: "x", estornado: false })).toMatch(/não é estornado/);
    expect(podeEstornarMovimento({ origem_tipo: "recebimento_compra", estorno_de: null, estornado: false })).toMatch(/recebimento/);
  });
});

describe("recebimento", () => {
  it("saldo por item, recebimento parcial e excesso", () => {
    expect(saldoAReceber(100, 60)).toBe(40);
    expect(conferirRecebimento([{ rotulo: "Item 1", pedida: 100, recebida: 60, agora: 40 }])).toBeNull();
    expect(conferirRecebimento([{ rotulo: "Item 1", pedida: 100, recebida: 60, agora: 40.001 }])).toMatch(/Falta receber 40/);
    expect(conferirRecebimento([{ rotulo: "Item 1", pedida: 100, recebida: 0, agora: 0 }])).toMatch(/ao menos um/);
    expect(statusRecebimento([{ pedida: 100, recebida: 60 }, { pedida: 5, recebida: 0 }])).toBe("parcial");
    expect(statusRecebimento([{ pedida: 100, recebida: 100 }, { pedida: 5, recebida: 5 }])).toBe("recebido");
    expect(statusRecebimento([{ pedida: 100, recebida: 0 }])).toBe("pendente");
  });
  it("conversão de unidade e identidade da nota", () => {
    expect(qtdEstoque(3, 12)).toBe(36);
    expect(qtdEstoque(0.5, 0.1)).toBe(0.05);
    expect(normalizarDocumento("000123", "01")).toEqual({ numero: "123", serie: "1" });
    expect(normalizarDocumento(" 123 ", "")).toEqual({ numero: "123", serie: "" });
    expect(normalizarDocumento("a-12", "u")).toEqual({ numero: "A-12", serie: "U" });
  });
  it("quem faz o quê", () => {
    expect(permite("almoxarifado", "est.estoque", "receber")).toBe(true);
    expect(permite("almoxarifado", "est.estoque", "baixar")).toBe(true);
    expect(permite("compras", "est.estoque", "receber")).toBe(false);
    expect(permite("compras", "cmp.pedidos", "receber")).toBe(true);
    expect(permite("almoxarifado", "cmp.pedidos", "estornar")).toBe(false);
    expect(permite("presidencia", "cmp.pedidos", "estornar")).toBe(true);
    const telas = modulosDo("almoxarifado").find((m) => m.id === "estoque")!.grupos.flatMap((g) => g.telas.map((t) => t.href));
    expect(telas).toEqual(expect.arrayContaining(["/estoque/entrada", "/estoque/baixa", "/estoque/saldos", "/estoque/movimentos"]));
  });
});
