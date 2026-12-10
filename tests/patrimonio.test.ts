import { describe, expect, it } from "vitest";
import { alertaLocacao, apurarCusto, direcaoDoPapel, papelDoTipo, podeMudarSituacao, situacaoDocumento, TIPO_DO_PAPEL, type LinhaCusto } from "@/lib/patrimonio/regras";
import { permite, podeArea, elaboraTipo } from "@/lib/permissoes";
import { MODULOS } from "@/lib/modulos";

describe("locação: papel do clube e direção financeira", () => {
  it("locador recebe, locatário paga; cada papel tem o seu tipo de contrato", () => {
    expect(direcaoDoPapel("locador")).toBe("receber");
    expect(direcaoDoPapel("locatario")).toBe("pagar");
    expect(papelDoTipo(TIPO_DO_PAPEL.locador)).toBe("locador");
    expect(papelDoTipo(TIPO_DO_PAPEL.locatario)).toBe("locatario");
    expect(papelDoTipo("patrocinio")).toBeNull();
  });
  it("alerta de vigência pelo fim do contrato", () => {
    expect(alertaLocacao("2026-01-01", "2027-01-31", "2026-12-10", 90)).toEqual({ alerta: "vence_em_breve", dias: 52 });
    expect(alertaLocacao("2026-01-01", "2027-12-31", "2026-12-10", 90)).toMatchObject({ alerta: "vigente" });
    expect(alertaLocacao("2026-01-01", "2026-12-01", "2026-12-10", 90)).toEqual({ alerta: "vencida", dias: -9 });
    expect(alertaLocacao("2027-02-01", null, "2026-12-10", 90)).toMatchObject({ alerta: "a_iniciar" });
    expect(alertaLocacao("2026-01-01", null, "2026-12-10", 90)).toEqual({ alerta: "indeterminada", dias: null });
  });
});

describe("documentos: situação pela validade", () => {
  it("vencido, vence em breve (inclusive hoje), válido, sem validade e substituído", () => {
    expect(situacaoDocumento("2026-12-09", "2026-12-10", 60)).toEqual({ situacao: "vencido", dias: -1 });
    expect(situacaoDocumento("2026-12-10", "2026-12-10", 60)).toEqual({ situacao: "vence_em_breve", dias: 0 });
    expect(situacaoDocumento("2027-02-08", "2026-12-10", 60)).toEqual({ situacao: "vence_em_breve", dias: 60 });
    expect(situacaoDocumento("2027-02-09", "2026-12-10", 60)).toEqual({ situacao: "valido", dias: 61 });
    expect(situacaoDocumento(null, "2026-12-10", 60).situacao).toBe("sem_validade");
    // Renovado: o antigo não alerta mais, mesmo vencido.
    expect(situacaoDocumento("2026-01-01", "2026-12-10", 60, true).situacao).toBe("substituido");
  });
});

describe("ordem de manutenção: transições", () => {
  it("exige solução para concluir, motivo para cancelar e para reabrir", () => {
    expect(podeMudarSituacao("aberta", "em_andamento", {}).ok).toBe(true);
    expect(podeMudarSituacao("aberta", "concluida", {}).ok).toBe(false);
    expect(podeMudarSituacao("aberta", "concluida", { solucao: "Troca do registro" }).ok).toBe(true);
    expect(podeMudarSituacao("em_andamento", "cancelada", { motivo: "x" }).ok).toBe(false);
    expect(podeMudarSituacao("concluida", "em_andamento", {}).ok).toBe(false);
    expect(podeMudarSituacao("concluida", "em_andamento", { motivo: "Voltou a vazar" }).ok).toBe(true);
    expect(podeMudarSituacao("cancelada", "aberta", { motivo: "reabrir" }).ok).toBe(false);
  });
  it("não cancela com compra em andamento", () => {
    expect(podeMudarSituacao("aguardando_compra", "cancelada", { motivo: "Não precisa mais", comprasAbertas: 1 })).toMatchObject({ ok: false, motivo: expect.stringMatching(/requisição/) });
  });
});

describe("custo pela origem financeira", () => {
  const l = (o: Partial<LinhaCusto>): LinhaCusto => ({
    pedido_item_id: "a", pedido_status: "enviado", qtd_pedido: 3, valor_item_pedido: 100, qtd_recebida: null, titulo_situacao: null, titulo_valor: null,
    titulo_baixado: null, titulo_cancelado: false, ...o,
  });
  it("comprometido pelo pedido, efetivo pelo recebido com nota, pago pela parte baixada do título", () => {
    const c = apurarCusto(250, [
      l({ qtd_recebida: 1, titulo_situacao: "gerado", titulo_valor: 200, titulo_baixado: 100 }),   // 33,33 recebido, título 50% pago
      l({ qtd_recebida: 2, titulo_situacao: "gerado", titulo_valor: 66.67, titulo_baixado: 0 }),  // 66,67
      l({ pedido_item_id: "b", valor_item_pedido: 50, qtd_pedido: 1 }),                            // ainda não recebido
      l({ pedido_item_id: "c", pedido_status: "cancelado", valor_item_pedido: 999, qtd_pedido: 1, qtd_recebida: 1, titulo_situacao: "gerado", titulo_valor: 999 }),
    ]);
    expect(c).toMatchObject({ previsto: 250, comprometido: 150, efetivo: 100, pago: 16.67, sem_titulo: 0, desvio: -150, desvio_pct: -60 });
  });
  it("recebido sem título gerado conta no efetivo e aparece separado", () => {
    expect(apurarCusto(0, [l({ qtd_recebida: 3, titulo_situacao: "pendente" })])).toMatchObject({ efetivo: 100, pago: 0, sem_titulo: 100, desvio_pct: null });
  });
});

describe("permissões do Patrimônio", () => {
  it("administrativo opera imóveis, bens, manutenção e minuta de locação; jurídico e financeiro consultam", () => {
    expect(podeArea("administrativo", "patrimonio", "editar")).toBe(true);
    expect(["ver", "cadastrar", "manutencao"].every((a) => permite("administrativo", "pat.patrimonio", a as never))).toBe(true);
    expect(permite("administrativo", "pat.patrimonio", "configurar")).toBe(false);
    expect(elaboraTipo("administrativo", "patrimonio")).toBe(true);
    expect(permite("administrativo", "cmp.requisicoes", "solicitar")).toBe(true);
    expect(permite("juridico", "pat.patrimonio", "ver") && !permite("juridico", "pat.patrimonio", "cadastrar")).toBe(true);
    expect(podeArea("financeiro", "patrimonio") && !podeArea("financeiro", "patrimonio", "editar")).toBe(true);
    for (const p of ["comercial", "compras", "saude", "comissao", "almoxarifado", "executivo"] as const) expect(permite(p, "pat.patrimonio", "ver")).toBe(false);
  });
  it("o módulo saiu de implantação e não tem tela 'em breve'", () => {
    const m = MODULOS.find((x) => x.id === "patrimonio")!;
    expect(m.implantacao).toBeFalsy();
    expect(m.grupos.flatMap((g) => g.telas).some((t) => t.breve)).toBe(false);
  });
});
