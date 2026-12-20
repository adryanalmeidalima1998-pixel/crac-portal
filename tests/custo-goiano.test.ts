import { it, expect } from "vitest";
import {
  inicial,
  modelo,
  proposta,
  projetar,
  encargo,
} from "@/lib/custo-goiano";
import { despachos, classes, registro } from "@/lib/rotina";
import { lote } from "@/lib/lote-acessos";
import { randomUUID } from "node:crypto";
const pdf = {
  salarios: 900000,
  moradia: 100000,
  comissoes: 100,
  total: 1000100,
};
const dados = inicial({
  atletas: 900000,
  funcionarios: 100000,
  nAtletas: 4,
  nPessoal: 2,
  nPdf: 4,
  nPendentes: 0,
  global: 1000000,
  linhas: pdf,
  impresso: pdf,
  planilha: "1".repeat(64),
  documento: "a".repeat(64),
  data: "2026-12-01",
});
it("uma comissão financeira entra uma vez e funcionários continuam", () => {
  const r = projetar(
    { ...dados, inicio: "2026-12", comissaoDezembro: 100 },
    4000000,
  );
  expect(r.meses.map((m) => m.comissoes)).toEqual([100, 0, 0]);
  expect(r.total).toBe(3000100);
  expect(r.meta).toBeNull();
  expect(r.encargos).toBeNull();
  expect(modelo.safeParse({ ...dados, comissaoDezembro: 100 }).success).toBe(
    false,
  );
});
it("separa cobertura, previsão e custo direto com bases não sobrepostas", () => {
  const x = {
    ...dados,
    baseAssociacao: 200000,
    baseSaf: 300000,
    operacao: 15000,
    adicional: 10000,
    cobertura: 3000000,
  };
  const r = projetar(x, 4000000);
  expect(r.total).toBe(3786000);
  expect(r.meta).toBe(786000);
  expect(r.diferenca).toBe(214000);
  expect(projetar({ ...x, cobertura: 4000000 }, 4000000).meta).toBe(0);
  expect(modelo.safeParse({ ...x, baseSaf: 800001 }).success).toBe(false);
  expect(
    modelo.safeParse({ ...x, origem: { ...x.origem, global: 1 } }).success,
  ).toBe(false);
});
it("inclui apenas a base registrada e cobra o custo único uma vez", () => {
  expect(proposta(100000, 3900, 10000, 5000, 3)).toEqual({
    mensal: 149000,
    encargos: 39000,
    total: 452000,
  });
  expect(encargo(1, 5000)).toBe(1);
  expect(() => proposta(10, 3900, 0, -1, 3)).toThrow();
});
it("limita urgência, impede autoconferência e separa as funções", () => {
  const x = {
    id: randomUUID(),
    entidade: randomUUID(),
    assunto: "Material urgente",
    referencia: "CRAC-1",
    classe: "urgencia",
    centavos: 15000,
    prazo: null,
  };
  expect(registro.safeParse(x).success).toBe(true);
  expect(registro.safeParse({ ...x, centavos: 15001 }).success).toBe(false);
  expect(classes("auxiliar")).not.toContain("urgencia");
  expect(despachos("auxiliar", "despesa", true, [])).toEqual([]);
  expect(despachos("pagamentos", "despesa", false, [])).toContain("conferido");
  expect(despachos("pagamentos", "despesa", false, ["devolvido"])).toEqual([]);
  expect(despachos("vice", "urgencia", false, [])).toEqual([]);
});
it("não importa administradores ou contas repetidas em lote", () => {
  const p = {
    nome: "Teste",
    email: "teste@cracoficial.com.br",
    perfil: "auxiliar",
  };
  expect(lote.safeParse([p]).success).toBe(true);
  expect(lote.safeParse([p, p]).success).toBe(false);
  expect(lote.safeParse([{ ...p, perfil: "admin" }]).success).toBe(false);
});
import { impacto } from "@/lib/custo-goiano";
it("a proposta nova usa somente os meses cobertos e pode consumir folga sem gerar meta", () => {
  const d = {
    ...dados,
    baseAssociacao: 0,
    baseSaf: 0,
    adicional: 0,
    operacao: 0,
    cobertura: 3100000,
  };
  const p = projetar(d, 4000000);
  const a = impacto(p, d, proposta(10000, 0, 0, 1000, 5), 5);
  expect(a.custo).toBe(31000);
  expect(a.meta).toBe(0);
  const b = impacto(p, d, proposta(100000, 0, 0, 1000, 2), 2);
  expect(b.custo).toBe(201000);
  expect(b.meta).toBe(101000);
});
