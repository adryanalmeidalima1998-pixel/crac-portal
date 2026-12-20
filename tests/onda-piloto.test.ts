import { it, expect } from "vitest";
import { pacotePiloto, validarPiloto } from "@/server/governanca/piloto";
import { totais, type Linha } from "@/server/comercial/onda";
import { randomUUID } from "node:crypto";
const cab = {
  entidade: randomUUID(),
  jogo: randomUUID(),
  externo: "A12",
  revisao: 1,
  data: "2027-01-15",
};
it("impede campos clínicos em resumo", () => {
  const fis = { ...cab, tipo: "fisiologia", sessoes: 1, participantes: 17 };
  expect(pacotePiloto.safeParse(fis).success).toBe(true);
  expect(pacotePiloto.safeParse({ ...fis, diagnostico: "teste" }).success).toBe(
    false,
  );
});
it("valida o prazo do piloto e os titulares", () => {
  const v = pacotePiloto.parse({
    ...cab,
    tipo: "escalacao",
    lista: Array.from({ length: 11 }, (_, n) => ({
      papel: "titular",
      atleta: n + 1,
      camisa: n + 1,
    })),
  });
  expect(() => validarPiloto(v, "2027-03-31")).not.toThrow();
  expect(() => validarPiloto(v, "2027-04-01")).toThrow();
  if (v.tipo === "escalacao") v.lista[2].camisa = 1;
  expect(() => validarPiloto(v, "2026-12-22")).toThrow();
});
it("separa bens e baixas, sem repetir contrato, título ou contar uma reserva", () => {
  const v = {
    contrato: "a",
    validacao: "vigente",
    titulo: "c",
    bruto: 100000,
    troca: 60000,
    bens: 5000,
    recebido: 10001,
  } as Linha;
  expect(totais([v, v, { ...v, contrato: null }])).toEqual({
    bruto: 100000,
    troca: 60000,
    bens: 5000,
    recebido: 10001,
  });
});
