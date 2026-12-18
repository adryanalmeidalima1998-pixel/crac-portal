import { describe, expect, it } from "vitest";
import { alcadaCobre, dividirAtendimento, podeExecutar, proximaAcao, validarItens, valorCompra, type Alcada } from "@/lib/compras/requisicoes";
import { modulosDo } from "@/lib/modulos";
import { permite } from "@/lib/permissoes";

const alc = (p: Partial<Alcada>): Alcada => ({ perfil: null, usuario_id: null, valor_maximo: null, centro_custo_id: null, ativo: true, ...p });
const ALCADAS = [alc({ perfil: "administrativo", valor_maximo: 10000 }), alc({ perfil: "presidencia" }), alc({ usuario_id: "u-dm", valor_maximo: 500, centro_custo_id: "cc-sau" })];

describe("divisão estoque x compra", () => {
  it("usa o disponível e compra só o que falta", () => {
    expect(dividirAtendimento(10, 4, true)).toEqual({ qtd_estoque: 4, qtd_compra: 6 });
    expect(dividirAtendimento(10, 15, true)).toEqual({ qtd_estoque: 10, qtd_compra: 0 });
    expect(dividirAtendimento(10, 15, false)).toEqual({ qtd_estoque: 0, qtd_compra: 10 });
    expect(dividirAtendimento(0.3, 0.1, true)).toEqual({ qtd_estoque: 0.1, qtd_compra: 0.2 });
    expect(dividirAtendimento(5, -2, true)).toEqual({ qtd_estoque: 0, qtd_compra: 5 });
  });
  it("valor da alçada é só a parte a comprar", () => {
    expect(valorCompra([{ qtd_compra: 6, valor_unitario_estimado: 89.9 }, { qtd_compra: 0, valor_unitario_estimado: 1000 }])).toBe(539.4);
  });
  it("exige valor estimado só do que vai ser comprado", () => {
    expect(validarItens([{ descricao: "Bola", quantidade: 10, qtd_compra: 0, valor_unitario_estimado: null, centro_custo_id: "x" }])).toBeNull();
    expect(validarItens([{ descricao: "Bola", quantidade: 10, qtd_compra: 2, valor_unitario_estimado: null, centro_custo_id: "x" }])).toMatch(/valor unitário/);
    expect(validarItens([])).toMatch(/ao menos/);
  });
});

describe("alçadas e quem decide", () => {
  const exec = { id: "u-exec", perfil: "administrativo" };
  const pres = { id: "u-pres", perfil: "presidencia" };
  const saude = { id: "u-dm", perfil: "saude" };
  const req = (p: Partial<Parameters<typeof podeExecutar>[2]> = {}) => ({ status: "aguardando_aprovacao" as const, solicitante_id: "u-sol", valor: 2000, centros: ["cc-fut"], ...p });
  it("teto e centro de custo", () => {
    expect(alcadaCobre(ALCADAS, exec, 10000, ["cc-fut"])).toBe(true);
    expect(alcadaCobre(ALCADAS, exec, 10000.01, ["cc-fut"])).toBe(false);
    expect(alcadaCobre(ALCADAS, pres, 1e9, ["a", "b"])).toBe(true);
    expect(alcadaCobre(ALCADAS, saude, 400, ["cc-sau"])).toBe(true);
    expect(alcadaCobre(ALCADAS, saude, 400, ["cc-sau", "cc-fut"])).toBe(false);
  });
  it("aprova com alçada; sem alçada, bloqueia; ninguém aprova a própria", () => {
    expect(podeExecutar("aprovar", exec, req(), ALCADAS).ok).toBe(true);
    expect(podeExecutar("aprovar", exec, req({ valor: 20000 }), ALCADAS)).toMatchObject({ ok: false, motivo: expect.stringMatching(/alçada/) });
    expect(podeExecutar("aprovar", { id: "u-fin", perfil: "financeiro" }, req(), ALCADAS).ok).toBe(false);
    expect(podeExecutar("aprovar", pres, req({ solicitante_id: "u-pres" }), ALCADAS)).toMatchObject({ ok: false, motivo: expect.stringMatching(/própria/) });
    expect(podeExecutar("devolver", exec, req(), ALCADAS).ok).toBe(true);
  });
  it("transições: só o dono edita e envia; aprovar exige status certo", () => {
    expect(podeExecutar("enviar", { id: "u-sol", perfil: "saude" }, req({ status: "rascunho" }), ALCADAS).ok).toBe(true);
    expect(podeExecutar("editar", exec, req({ status: "devolvida" }), ALCADAS).ok).toBe(false);
    expect(podeExecutar("aprovar", pres, req({ status: "rascunho" }), ALCADAS).ok).toBe(false);
    expect(podeExecutar("cancelar", { id: "u-sol", perfil: "saude" }, req({ status: "aprovada" }), ALCADAS).ok).toBe(false);
  });
  it("próxima ação", () => {
    expect(proximaAcao({ status: "aprovada", compra_pendente: true, entrega_pendente: true })).toBe("Almoxarifado e Compras");
    expect(proximaAcao({ status: "devolvida", compra_pendente: false, entrega_pendente: false })).toMatch(/Solicitante/);
  });
});

describe("experiência por papel", () => {
  it("solicitante vê só requisições; Compras vê a fila; almoxarifado vê o estoque", () => {
    const telas = (p: Parameters<typeof modulosDo>[0], m: string) => modulosDo(p).find((x) => x.id === m)?.grupos.flatMap((g) => g.telas.map((t) => t.href)) ?? [];
    expect(telas("saude", "compras")).toEqual([]);
    expect(permite("saude","cmp.requisicoes","solicitar")).toBe(false);
    expect(telas("comissao","compras")).toEqual(["/compras/requisicoes", "/compras/requisicoes/nova"]);
    expect(telas("compras", "compras")).toContain("/compras/necessidades");
    expect(telas("almoxarifado", "estoque")).toContain("/estoque/entregas");
    expect(modulosDo("saude").some((m) => m.id === "estoque")).toBe(false);
    // Etapa 7: o administrativo (CRAC Propriedades) pede compras para as manutenções.
    expect(modulosDo("administrativo").map((m) => m.id)).toEqual(["inteligencia", "programacao", "operacao", "compras", "juridico", "patrimonio", "rh"]);
    expect(permite("almoxarifado", "est.estoque", "entregar")).toBe(true);
    expect(permite("compras", "est.estoque", "entregar")).toBe(false);
  });
});
