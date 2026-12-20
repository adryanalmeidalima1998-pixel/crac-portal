import { it, expect } from "vitest";
import { totaisFolha, vincularFolha, estimar } from "@/lib/folha-goiano";
import { apurar, type Plano } from "@/lib/previsao";
import { modulosDo } from "@/lib/modulos";

const plano: Plano = {
  referencia: 5000000,
  escopo: "pendente",
  meses: [],
  conferido: false,
  criterio: "",
  alerta: null,
  folha: "",
};
function matriz() {
  const m = Array.from({ length: 67 }, () => Array<unknown>(5).fill(null));
  m[0][4] = "REMUNERAÇÃO";
  m[1][0] = "ATLETAS";
  m[38][0] = "FUNCIONÁRIOS";
  m[61][3] = "GLOBAL";
  m[2][1] = "T1";
  m[2][4] = m[35][4] = 3400.11;
  m[3][1] = "T2";
  m[39][1] = "T3";
  m[39][4] = m[59][4] = 800.21;
  m[61][4] = 4200.32;
  m[64][3] = "60% SOBRE O SALÁRIO REGISTRADO";
  m[65][3] = "39% SOBRE O SALÁRIO REGISTRADO";
  return m;
}
it("projeta valores agregados de janeiro a março sem tratar pendências como zero", () => {
  const f = totaisFolha(matriz());
  expect(f.pendentes).toBe(1);
  expect(JSON.stringify(f)).not.toContain("T1");
  const d = vincularFolha(plano, f, "2026-12-20", null, null);
  expect(d.meses.map((m) => m.periodo)).toEqual([
    "2027-01",
    "2027-02",
    "2027-03",
  ]);
  expect(
    d.meses.every((m) => m.encargos === null && m.negociacoes === null),
  ).toBe(true);
  expect(apurar(d)).toMatchObject({ total: 1260096, margem: null });
  expect(() => vincularFolha(d, f, "2026-12-20", null, null)).toThrow(
    /preenchidos/,
  );
});
it("confere subtotais e o total sem armazenar pessoas", () => {
  for (const i of [35, 59, 61]) {
    const m = matriz();
    m[i][4] = 0;
    expect(() => totaisFolha(m)).toThrow();
  }
});
it("soma exclusivamente encargos sobre as bases informadas", () => {
  const f = totaisFolha(matriz());
  expect(estimar(f, 10000, 20000)).toBe(13800);
  expect(estimar(f, 0, null)).toBeNull();
  expect(() => estimar(f, 420032, 1)).toThrow();
  expect(
    apurar(vincularFolha(plano, f, "2026-12-20", 10000, 20000)).total,
  ).toBe(1260096 + 41400);
});
it("respeita os perfis também nos atalhos", () => {
  const links = (perfil: Parameters<typeof modulosDo>[0]) =>
    modulosDo(perfil).flatMap((m) =>
      m.grupos.flatMap((g) => g.telas.map((t) => t.href)),
    );
  for (const href of [
    "/comercial/propriedades",
    "/goiano",
    "/financeiro/parceiros?papel=fornecedor",
  ]) {
    expect(links("admin")).toContain(href);
    expect(links("executivo")).not.toContain(href);
    expect(links("fisioterapia")).not.toContain(href);
  }
  expect(links("comercial")).not.toContain("/goiano");
  expect(links("compras")).toContain("/financeiro/parceiros?papel=fornecedor");
});
