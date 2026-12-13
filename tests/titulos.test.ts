import { describe, expect, it } from "vitest";
import {
  competenciaDe, gerarParcelas, situacaoParcela, situacaoTitulo, somarMeses, validarBaixa, validarParcelas, valorCaixa,
} from "@/lib/finance/titulos";
import { modulosDo, moduloDaRota } from "@/lib/modulos";
import { permite, podeArea } from "@/lib/permissoes";

describe("parcelas", () => {
  it("divide o total e põe a diferença de centavos na primeira parcela", () => {
    const p = gerarParcelas(1000, 3, "2027-01-31");
    expect(p.map((x) => x.valor)).toEqual([333.34, 333.33, 333.33]);
    expect(p.reduce((a, x) => a + Math.round(x.valor * 100), 0)).toBe(100000);
    expect(p.map((x) => x.vencimento)).toEqual(["2027-01-31", "2027-02-28", "2027-03-31"]);
  });
  it("respeita ano bissexto e virada de ano", () => {
    expect(somarMeses("2027-12-31", 2)).toBe("2028-02-29");
    expect(somarMeses("2027-11-15", 3)).toBe("2028-02-15");
  });
  it("recusa quantidade inválida e valor pequeno demais", () => {
    expect(() => gerarParcelas(100, 0, "2027-01-01")).toThrow();
    expect(() => gerarParcelas(0.02, 3, "2027-01-01")).toThrow();
  });
  it("confere a soma de parcelas editadas", () => {
    expect(validarParcelas(100, [{ vencimento: "2027-01-10", valor: 60 }, { vencimento: "2027-02-10", valor: 40 }])).toBeNull();
    expect(validarParcelas(100, [{ vencimento: "2027-01-10", valor: 60 }, { vencimento: "2027-02-10", valor: 39.99 }])).toMatch(/soma/);
    expect(validarParcelas(100, [{ vencimento: "", valor: 100 }])).toMatch(/vencimento/);
  });
});

describe("situação", () => {
  const hoje = "2027-03-10";
  it("parcela: aberta, vencida, parcial (com e sem atraso) e quitada", () => {
    expect(situacaoParcela({ valor: 100, baixado: 0, vencimento: "2027-03-10" }, hoje)).toEqual({ situacao: "aberto", vencida: false });
    expect(situacaoParcela({ valor: 100, baixado: 0, vencimento: "2027-03-09" }, hoje)).toEqual({ situacao: "vencido", vencida: true });
    expect(situacaoParcela({ valor: 100, baixado: 40, vencimento: "2027-03-20" }, hoje)).toEqual({ situacao: "parcial", vencida: false });
    expect(situacaoParcela({ valor: 100, baixado: 40, vencimento: "2027-03-01" }, hoje)).toEqual({ situacao: "parcial", vencida: true });
    expect(situacaoParcela({ valor: 100, baixado: 100, vencimento: "2027-03-01" }, hoje)).toEqual({ situacao: "quitado", vencida: false });
  });
  it("título: quitado só com todas as parcelas pagas; cancelado prevalece", () => {
    const ps = [{ valor: 50, baixado: 50, vencimento: "2027-03-01" }, { valor: 50, baixado: 0, vencimento: "2027-04-01" }];
    expect(situacaoTitulo(ps, hoje).situacao).toBe("parcial");
    expect(situacaoTitulo(ps.map((p) => ({ ...p, baixado: p.valor })), hoje).situacao).toBe("quitado");
    expect(situacaoTitulo(ps, hoje, true).situacao).toBe("cancelado");
    expect(situacaoTitulo([{ valor: 50, baixado: 0, vencimento: "2027-01-01" }], hoje)).toEqual({ situacao: "vencido", vencida: true });
  });
});

describe("baixa", () => {
  it("aceita parcial, recusa acima do saldo e parcela quitada", () => {
    expect(validarBaixa({ valor: 100, baixado: 0 }, 40)).toBeNull();
    expect(validarBaixa({ valor: 100, baixado: 40 }, 60.01)).toMatch(/saldo/);
    expect(validarBaixa({ valor: 100, baixado: 100 }, 1)).toMatch(/quitada/);
    expect(validarBaixa({ valor: 100, baixado: 0 }, 0)).toMatch(/maior que zero/);
  });
  it("valor de caixa soma juros e multa e tira desconto, sem erro de centavos", () => {
    expect(valorCaixa({ valor: 0.1, juros: 0.2, multa: 0, desconto: 0 })).toBe(0.3);
    expect(valorCaixa({ valor: 100, juros: 2.5, multa: 1, desconto: 10 })).toBe(93.5);
  });
  it("competência vai para o primeiro dia do mês", () => {
    expect(competenciaDe("2027-02")).toBe("2027-02-01");
    expect(competenciaDe("2027-02-17")).toBe("2027-02-01");
    expect(competenciaDe("2027-13")).toBeNull();
  });
});

describe("permissões e módulos", () => {
  it("financeiro opera títulos mas não estorna; presidência estorna; saúde não vê", () => {
    expect(permite("financeiro", "fin.titulos", "baixar")).toBe(true);
    expect(permite("financeiro", "fin.titulos", "estornar")).toBe(false);
    expect(permite("presidencia", "fin.titulos", "estornar")).toBe(true);
    expect(permite("saude", "fin.titulos", "ver")).toBe(false);
    expect(permite("executivo", "cad.parceiros", "ver")).toBe(false);
  });
  it("cada perfil vê só os seus módulos", () => {
    const ids = (p: Parameters<typeof modulosDo>[0]) => modulosDo(p).map((m) => m.id);
    // Desde a etapa 2, quem pede compras (saúde, financeiro, executivo, comissão) também entra em Compras.
    expect(ids("saude")).toEqual(["inteligencia", "programacao", "operacao", "compras", "saude"]);
    // Desde a etapa 5, financeiro (ativa parcelas de contratos) e executivo (contratos de imagem) também entram em Jurídico.
    // Etapa 6: o financeiro consulta o painel comercial (contratado, a receber e recebido dos patrocínios).
    // Etapa 7: o financeiro consulta o Patrimônio (aluguéis e custo das manutenções); o administrativo opera a CRAC Propriedades.
    expect(ids("financeiro")).toEqual(["inteligencia", "programacao", "operacao", "financeiro", "compras", "juridico", "comercial", "patrimonio"]);
    // Etapa 17: o executivo de futebol mantém as temporadas (Configurações só com essa tela).
    expect(ids("executivo")).toEqual(["inteligencia", "operacao", "compras", "juridico", "futebol", "saude", "scouting", "configuracoes"]);
    expect(ids("administrativo")).toEqual(["inteligencia", "programacao", "operacao", "compras", "juridico", "patrimonio", "rh"]);
    expect(ids("admin")).toContain("configuracoes");
    // Etapa 17: a presidência entra em Configurações pelas operações que decide (alçadas, cadastros, temporadas, auditoria).
    expect(ids("presidencia")).toContain("configuracoes");
    expect(podeArea("comissao", "elenco", "editar")).toBe(false);
  });
  it("telas que exigem edição somem para quem só consulta", () => {
    const fin = modulosDo("presidencia").find((m) => m.id === "scouting")!;
    expect(fin.grupos.flatMap((g) => g.telas).some((t) => t.href === "/scouting/importacoes")).toBe(true);
    const exe = modulosDo("executivo").find((m) => m.id === "scouting")!;
    expect(exe.grupos.flatMap((g) => g.telas).some((t) => t.href === "/scouting/importacoes")).toBe(false);
  });
  it("a rota escolhe o menu do módulo certo (prefixo mais longo)", () => {
    const mods = modulosDo("admin");
    expect(moduloDaRota(mods, "/financeiro/titulos/abc")?.id).toBe("financeiro");
    expect(moduloDaRota(mods, "/relatorios")?.id).toBe("financeiro");
    expect(moduloDaRota(mods, "/scouting/relatorios")?.id).toBe("scouting");
    expect(moduloDaRota(mods, "/dm")?.id).toBe("saude");
    expect(moduloDaRota(mods, "/usuarios")?.id).toBe("configuracoes");
  });
});
