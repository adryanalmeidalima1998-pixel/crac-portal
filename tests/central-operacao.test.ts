import { describe,it,expect } from "vitest";
import { podeCentral,validaDecisao } from "@/lib/central-decisoes";
import { departamentosDe,gerenciaOperacao,prazoTarefa,resumoOperacao,tarefasParaMando,DEPARTAMENTOS,proximosJogosOperacionais,setoresOperacao } from "@/lib/operacao-jogos";
import { modulosDo } from "@/lib/modulos";
describe("Governança e operação",()=>{
 it("restringe decisões e valida as ações por tipo e motivo",()=>{
  expect(podeCentral("presidencia")).toBe(true);expect(podeCentral("admin")).toBe(true);expect(podeCentral("executivo")).toBe(false);
  expect(validaDecisao("pedido","aprovar","")).toBeNull();expect(validaDecisao("contrato","recusar","motivo longo")).not.toBeNull();expect(validaDecisao("requisicao","devolver","x")).not.toBeNull();
  expect(validaDecisao("configuracao","resolver","decisão válida")).toBeNull();
 });
 it("gera o modelo completo e separa jogos em casa",()=>{
  const casa=tarefasParaMando("casa"),fora=tarefasParaMando("fora");
  expect(new Set(casa.map(t=>t.departamento)).size).toBe(Object.keys(DEPARTAMENTOS).length);
  expect(new Set(casa.map(t=>t.chave)).size).toBe(casa.length);
  expect(fora.some(t=>t.departamento==="arena")).toBe(false);expect(casa.length).toBeGreaterThan(fora.length);
 });
 it("executivo tem o mesmo checklist operacional da presidência e o módulo na navegação",()=>{
  expect(gerenciaOperacao("executivo")).toBe(true);
  expect(departamentosDe("executivo")).toEqual(departamentosDe("presidencia"));
  expect(modulosDo("executivo").find(m=>m.id==="operacao")?.inicio).toBe("/operacao");
 });
 it("prévia por setor e progresso real não confundem modelo com tarefas confirmadas",()=>{
  const casa=setoresOperacao("casa",false,[]),fora=setoresOperacao("fora",false,[]);
  expect(casa).toHaveLength(12);
  expect(casa.every(s=>!s.aberto&&s.total===0&&s.previstas>0)).toBe(true);
  expect(fora.some(s=>s.departamento==="arena"||s.departamento==="seguranca")).toBe(false);
  const real=setoresOperacao("casa",true,[{departamento:"logistica",status:"concluido"},{departamento:"logistica",status:"bloqueado"},{departamento:"logistica",status:"dispensado"}]);
  expect(real).toHaveLength(1);
  expect(real[0]).toMatchObject({total:2,concluidas:1,bloqueadas:1,pct:50});
 });
 it("seleciona jogos futuros agendados em ordem cronológica",()=>{
  const j=(data:string,horario:string|null,status:string)=>({data,horario,status});
  const antes=j("2026-12-11","16:00","agendado"),cancelado=j("2026-12-12","16:00","cancelado"),adiado=j("2026-12-12","10:00","adiado"),realizado=j("2026-12-12","10:00","realizado"),hoje=j("2026-12-12","16:00","agendado"),semHora=j("2026-12-12",null,"agendado"),amanha=j("2026-12-13","08:00","agendado");
  expect(proximosJogosOperacionais([amanha,antes,cancelado,realizado,adiado,semHora,hoje],"2026-12-12")).toEqual([hoje,semHora,amanha]);
 });
 it("prazos acompanham a data do jogo e não inventam horário",()=>{
  expect(prazoTarefa("2027-01-02","16:00",-168)).toBe("2026-12-26T16:00");
  expect(prazoTarefa("2027-01-02",null,48)).toBe("2027-01-04");
 });
 it("exclui dispensas do progresso e restringe departamentos",()=>{
  expect(resumoOperacao([{status:"concluido"},{status:"bloqueado"},{status:"dispensado"}])).toMatchObject({pct:50,total:2,concluidas:1,bloqueadas:1});
  expect(departamentosDe("cozinha")).toContain("nutricao");expect(departamentosDe("cozinha")).not.toContain("financeiro");expect(gerenciaOperacao("financeiro")).toBe(false);
  expect(modulosDo("presidencia").map(m=>m.id)).toContain("aprovacoes");expect(modulosDo("comissao").map(m=>m.id)).not.toContain("aprovacoes");expect(modulosDo("cozinha").map(m=>m.id)).toContain("operacao");
 });
});
