import { it, expect } from "vitest";
import { Banco, corresponde } from "@/server/finance/tesouraria";
import { randomUUID } from "node:crypto";
import { cnpj } from "./compra-fixture";
import { codigo } from "@/server/governanca/base";
it("rejeita Pix CPF de PJ e validade invertida", () => {
  const documento = cnpj();
  const d = Banco.parse({
    entidade: randomUUID(),
    parceiro: randomUUID(),
    titular: "Teste",
    documento,
    tipo: "cnpj",
    pix: documento,
    agencia: "1",
    conta: "2",
    banco: "3",
    inicio: "2026-01-01",
    fim: "2026-12-31",
  });
  const p = { documento, tipo_pessoa: "PJ" };
  expect(corresponde(d, p)).toBe(true);
  expect(corresponde({ ...d, tipo: "cpf", pix: "52998224725" }, p)).toBe(false);
  expect(corresponde({ ...d, fim: "2025-01-01" }, p)).toBe(false);
  expect(codigo(Buffer.from("12345678901234567890").toString("hex"), 1)).toBe(
    "287082",
  );
});
