import {describe,it,expect} from "vitest";
import { normalizarDocumento,cnpjValido,dvCNPJ,formatoCNPJ } from "@/lib/documentos-fiscais";
import { repartirCentavos,saldoFonte } from "@/lib/finance/fontes";
import { permite } from "@/lib/permissoes";
describe("Governança 2027",()=>{
 it("preserva zeros e letras, valida DV de CNPJ sintético",()=>{
  for(const base of ["000123450001","AB01CD23EF45"]){const doc=base+dvCNPJ(base);expect(cnpjValido(doc)).toBe(true);expect(formatoCNPJ(doc)).toBe(true);expect(cnpjValido(doc.slice(0,-1)+((Number(doc.at(-1))+1)%10))).toBe(false);}
  expect(normalizarDocumento("ab.01c.d23/ef45-99")).toBe("AB01CD23EF4599");
  expect(normalizarDocumento("001.234.567-89")).toBe("00123456789");
  expect(formatoCNPJ("AB01CD23EF45AA")).toBe(false);
 });
 it("rateio em centavos exato e determinístico, sem ultrapassar cada capacidade",()=>{
  const linhas=[{id:"a",restante:3},{id:"b",restante:2},{id:"c",restante:1}];
  const r=repartirCentavos(5,linhas);expect(r.reduce((a,b)=>a+b.valor,0)).toBe(5);
  expect(r.every(x=>x.valor<=linhas.find(l=>l.id===x.id)!.restante)).toBe(true);
  expect(()=>repartirCentavos(7,linhas)).toThrow();
  expect(()=>repartirCentavos(1.5,linhas)).toThrow();
 });
 it("liberação, pagamento parcial, estorno e restituição",()=>{
  expect(saldoFonte(100000,100,20000,0)).toBe(80100);
  expect(saldoFonte(100000,100,10000,0)).toBe(90100);
  expect(saldoFonte(100000,100,10000,90100)).toBe(0);
 });
 it("não abre configuração de fontes ao executivo e à comissão",()=>{
  expect(permite("executivo","fin.gerencial","ver")).toBe(false);
  expect(permite("comissao","fin.gerencial","orcar")).toBe(false);
  expect(permite("financeiro","fin.gerencial","orcar")).toBe(false);
  expect(permite("presidencia","fin.gerencial","orcar")).toBe(true);
 });
});
import { lerDadosBancarios } from "@/lib/finance/importar-contas";
it("prévia de documento não completa dados ausentes",()=>{
 const r=lerDadosBancarios(["CRAC ASSOCIAÇÃO","Entidade teste","CNPJ: AB01CD23EF4599","BANCO: Banco teste","AGÊNCIA: 0001-2","CONTA CORRENTE: 000.005-6","CRAC STORE","Loja teste","BANCO: Banco teste","AGÊNCIA: 0001","CONTA CORRENTE:"]);
 expect(r[0]).toMatchObject({grupo:"CRAC",agencia:"0001",agencia_digito:"2",numero_conta:"000005",conta_digito:"6",incompleta:false});
 expect(r[1]).toMatchObject({grupo:"CRAC Store",numero_conta:"",incompleta:true});
});
