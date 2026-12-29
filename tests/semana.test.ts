import { describe, expect, it } from "vitest";
import { loteSchema } from "@/lib/nutricao/semana";
import {
  individual,
  clinico,
  producao,
  importar,
  servir,
} from "@/server/nutricao/semana";
import type { Perfil, Usuario } from "@/server/auth";
const usuario = (perfil: Perfil): Usuario => ({
  perfil,
  nome: "Teste",
  email: "a@example.org",
  id: "0",
  trocar_senha: false,
});
describe("Serviço do elenco", () => {
  it("isola porções, composição e histórico clínico", async () => {
    const k = usuario("cozinha"),
      n = usuario("nutricao"),
      s = usuario("saude");
    expect([producao(k), individual(k), clinico(k)]).toEqual([
      true,
      false,
      false,
    ]);
    expect([producao(n), individual(n), clinico(n)]).toEqual([
      true,
      true,
      false,
    ]);
    expect([producao(s), individual(s), clinico(s)]).toEqual([
      false,
      true,
      true,
    ]);
    await expect(importar(k, "{}", true)).rejects.toThrow("restrita");
    await expect(servir(s, "", true)).rejects.toThrow("permissão");
  });
  it("rejeita semana incompleta, repetição de atleta e dados clínicos dentro de porções", () => {
    const hash = "0".repeat(64),
      pdf = "JVBERi0" + "Y".repeat(120);
    const dia = Array(5).fill("Refeição");
    const semana = {
      horas: Array(5).fill("12:00"),
      dias: Array(7).fill(dia),
      pdf,
      hash,
    };
    const atleta = { id: 1, nome: "Teste", consulta: true };
    const d = {
      temporada: 2025,
      recebido: "2025-01-05",
      semana,
      composicao: { data: "2025-01-03", hash },
      anamnese: hash,
      atletas: [atleta],
    };
    expect(loteSchema.safeParse(d).success).toBe(true);
    for (const invalido of [
      { semana: { ...semana, dias: [dia] } },
      { atletas: [atleta, atleta] },
      {
        atletas: [
          {
            ...atleta,
            plano: {
              pdf,
              hash,
              objetivo: "outro",
              refeicoes: Array(5).fill({
                hora: "10:00",
                itens: [["Arroz", "100 g"]],
                diagnostico: "privado",
              }),
            },
          },
        ],
      },
    ])
      expect(loteSchema.safeParse({ ...d, ...invalido }).success).toBe(false);
  });
});
