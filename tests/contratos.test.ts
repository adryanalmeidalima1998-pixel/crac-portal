import { describe, expect, it } from "vitest";
import { condicaoAtendida, cronograma, extenso, planoAditivo, planoDistrato, podeAcaoContrato, situacaoVigencia, somarMesesIso } from "@/lib/juridico/contratos";
import { elaboraTipo } from "@/lib/permissoes";
import { modulosDo } from "@/lib/modulos";

describe("cronograma e extenso", () => {
  it("divide em centavos e respeita fim de mês", () => {
    expect(cronograma(1000, 3, "2026-01-31")).toEqual([{ vencimento: "2026-01-31", valor: 333.34 }, { vencimento: "2026-02-28", valor: 333.33 }, { vencimento: "2026-03-31", valor: 333.33 }]);
    expect(cronograma(12000, 4, "2026-01-10", 3).map((p) => p.vencimento)).toEqual(["2026-01-10", "2026-04-10", "2026-07-10", "2026-10-10"]);
    expect(somarMesesIso("2024-01-31", 1)).toBe("2024-02-29");
    expect(() => cronograma(0, 1, "2026-01-01")).toThrow(/maior que zero/);
  });
  it("valor por extenso", () => {
    expect(extenso(12000)).toBe("doze mil reais");
    expect(extenso(1250.5)).toBe("mil duzentos e cinquenta reais e cinquenta centavos");
    expect(extenso(1)).toBe("um real");
    expect(extenso(101)).toBe("cento e um reais");
    expect(extenso(2000000)).toBe("dois milhões de reais");
    expect(extenso(1001)).toBe("mil e um reais");
    expect(extenso(0.01)).toBe("um centavo");
  });
});

describe("aditivo e distrato", () => {
  const atuais = [
    { id: "1", numero: 1, vencimento: "2026-01-10", valor: 1000, baixado: 1000 },
    { id: "2", numero: 2, vencimento: "2026-02-10", valor: 1000, baixado: 400 },
    { id: "3", numero: 3, vencimento: "2026-03-10", valor: 1000, baixado: 0 },
    { id: "4", numero: 4, vencimento: "2026-04-10", valor: 1000, baixado: 0 },
    { id: "0", numero: 5, vencimento: "2026-01-20", valor: 500, baixado: 0 },
  ];
  it("pagas (mesmo parcial) ficam; abertas a partir do efeito saem", () => {
    const p = planoAditivo(atuais, "2026-02-01", [{ vencimento: "2026-03-10", valor: 1500 }], "substituir_abertas");
    expect(p.remover.map((x) => x.id)).toEqual(["3", "4"]);
    expect(p.manter.map((x) => x.id)).toEqual(["1", "2", "0"]);
    expect(p.total).toBe(1000 + 1000 + 500 + 1500);
    expect(planoAditivo(atuais, "2026-02-01", [{ vencimento: "2026-05-10", valor: 100 }], "somar_novas").remover).toEqual([]);
    expect(planoDistrato(atuais, "2026-03-01")).toMatchObject({ total: 2500 });
  });
});

describe("fluxo e papéis", () => {
  const c = (x = {}) => ({ status: "rascunho" as const, criado_por: "u-com", versao_atual: 1, ...x });
  it("quem faz cada etapa", () => {
    expect(podeAcaoContrato("enviar_revisao", { id: "u-com", perfil: "comercial" }, c(), true).ok).toBe(true);
    expect(podeAcaoContrato("enviar_revisao", { id: "u-com", perfil: "comercial" }, c({ versao_atual: 0 }), true).ok).toBe(false);
    expect(podeAcaoContrato("revisar", { id: "u-j", perfil: "juridico" }, c({ status: "em_revisao" }), false).ok).toBe(true);
    expect(podeAcaoContrato("revisar", { id: "u-p", perfil: "presidencia" }, c({ status: "em_revisao" }), true).ok).toBe(false);
    expect(podeAcaoContrato("aprovar", { id: "u-p", perfil: "presidencia" }, c({ status: "revisado" }), true).ok).toBe(true);
    expect(podeAcaoContrato("aprovar", { id: "u-p", perfil: "presidencia" }, c({ status: "revisado", criado_por: "u-p" }), true)).toMatchObject({ ok: false, motivo: expect.stringMatching(/próprio/) });
    expect(podeAcaoContrato("assinar", { id: "u-com", perfil: "comercial" }, c({ status: "aprovado" }), true).ok).toBe(false);
    expect(podeAcaoContrato("editar", { id: "u-com", perfil: "comercial" }, c({ status: "em_revisao" }), true).ok).toBe(false);
  });
  it("condição de ativação e vigência", () => {
    expect(condicaoAtendida("assinatura", "aprovado", "2026-01-01", "2026-06-01").ok).toBe(false);
    expect(condicaoAtendida("assinatura", "assinado", "2026-01-01", "2026-06-01").ok).toBe(true);
    expect(condicaoAtendida("inicio_vigencia", "assinado", "2026-07-01", "2026-06-01").ok).toBe(false);
    expect(condicaoAtendida("manual", "assinado", "2026-01-01", "2026-06-01").ok).toBe(false);
    expect(condicaoAtendida("manual", "assinado", "2026-01-01", "2026-06-01", true).ok).toBe(true);
    expect(situacaoVigencia("assinado", "2026-01-01", "2026-12-31", "2026-06-01")).toBe("vigente");
    expect(situacaoVigencia("assinado", "2026-01-01", "2026-12-31", "2027-01-01")).toBe("encerrado");
  });
  it("quem elabora cada tipo e atalhos nos módulos", () => {
    expect(elaboraTipo("comercial", "comercial")).toBe(true);
    expect(elaboraTipo("comercial", "patrimonio")).toBe(false);
    expect(elaboraTipo("executivo", "futebol")).toBe(false);
    expect(elaboraTipo("juridico", "patrimonio")).toBe(true);
    const telas = (p: Parameters<typeof modulosDo>[0], m: string) => modulosDo(p).find((x) => x.id === m)?.grupos.flatMap((g) => g.telas.map((t) => t.href)) ?? [];
    expect(telas("comercial", "comercial")).toContain("/juridico/contratos?tipo=patrocinio");
    expect(telas("executivo", "futebol")).not.toContain("/juridico/contratos?tipo=imagem_atleta");
    expect(telas("juridico", "juridico")).toEqual(expect.arrayContaining(["/juridico/minutas", "/juridico/minutas/nova", "/juridico/contratos", "/juridico/modelos"]));
    expect(telas("financeiro", "juridico")).toContain("/juridico/contratos");
    expect(telas("financeiro", "juridico")).not.toContain("/juridico/minutas/nova");
  });
});
