import { describe,it,expect } from "vitest";
import { consolidarExecutivo } from "@/lib/finance/executivo";
import type { Movimento } from "@/lib/finance/gerencial";
const m=(p:Partial<Movimento>):Movimento=>({estagio:"realizado",tipo:"despesa",origem_tipo:"lancamento",origem_id:"1",origem_numero:"1",descricao:"teste",entidade_id:"e",centro_custo_id:"c",natureza_id:"n",competencia:"2027-01-01",data_fluxo:"2027-01-02",valor:100,href:null,...p});
describe("Financeiro executivo",()=>{
 it("distingue obrigações documentadas, compromissos, previsões, caixa e exercícios",()=>{
  const d=consolidarExecutivo([m({tipo:"receita",valor:300}),m({}),m({estagio:"titulo_aberto",valor:40}),m({estagio:"pedido",valor:60,data_fluxo:null}),m({estagio:"previsto",valor:25}),m({competencia:"2026-12-01",valor:999,data_fluxo:"2026-12-05"}),m({estagio:"sem_titulo",valor:20})],[{centro_custo_id:"c",natureza_id:"n",competencia:"2027-01-01",valor:250}],"2027-01","2027-01","2027-01-15");
  expect(d.total).toMatchObject({receita:300,despesa:160,comprometido:60,previsto:25,orcado:250});
  expect(d.caixa).toEqual({recebido:300,pago:100});expect(d.vencimentos.pagar[0]).toBe(40);
 });
 it("não converte ausência de orçamento em zero",()=>{
  const d=consolidarExecutivo([],[],"2027-01","2027-12","2026-12-11");expect(d.total.orcado).toBeNull();expect(d.temDados).toBe(false);
 });
});
