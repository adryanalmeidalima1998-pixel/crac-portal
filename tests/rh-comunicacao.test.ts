import { describe,it,expect } from "vitest";
import { picoOcupacao,sobrepoe,dataValida,podeRH,podeOcupacaoAgregada } from "@/lib/rh";
import { interpretarPergunta,localizarTela } from "@/lib/inteligencia";
import { PROXIMOS,podeComunicacao } from "@/lib/comunicacao";
import { modulosDo } from "@/lib/modulos";
describe("RH, alojamento, comunicação e inteligência",()=>{
 it("considera pico simultâneo e saída exclusiva",()=>{
  expect(picoOcupacao([{inicio:"2027-01-01",fim:"2027-01-05"},{inicio:"2027-01-05",fim:null}])).toBe(1);
  expect(picoOcupacao([{inicio:"2027-01-01",fim:"2027-01-06"},{inicio:"2027-01-05",fim:null}])).toBe(2);
  expect(sobrepoe({inicio:"2027-01-01",fim:"2027-01-05"},{inicio:"2027-01-05",fim:null})).toBe(false);
  expect(dataValida("2027-02-30")).toBe(false);
 });
 it("protege nomes e documentos, disponibilizando apenas lotação para cozinha",()=>{
  expect(podeRH("administrativo")).toBe(true);expect(podeRH("cozinha")).toBe(false);expect(podeOcupacaoAgregada("cozinha")).toBe(true);
  expect(podeComunicacao("comercial")).toBe(true);expect(podeComunicacao("financeiro")).toBe(false);
  expect(PROXIMOS.revisao).toContain("aprovado");expect(PROXIMOS.producao).not.toContain("publicado");
 });
 it("reconhece comandos e consulta por ano sem abrir módulo proibido",()=>{
  expect(interpretarPergunta("Quanto custa o elenco planejado?").secao).toBe("montagem");
  expect(interpretarPergunta("Qual o resultado financeiro de 2027?")).toMatchObject({secao:"financeiro",ano:"2027"});
  expect(interpretarPergunta("Programação da semana").secao).toBe("agenda");
  expect(interpretarPergunta("Quais são minhas pendências?").secao).toBe("alertas");
  const telas=modulosDo("cozinha").flatMap(m=>m.grupos.flatMap(g=>g.telas));
  expect(localizarTela("Abrir pedido de compra",telas)).toBeNull();
  expect(localizarTela("Abrir relatório consolidado",telas)?.href).toBe("/relatorios/consolidado");
 });
});
