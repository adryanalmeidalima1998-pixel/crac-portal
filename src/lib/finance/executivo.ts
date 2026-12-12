import { type Movimento } from "./gerencial";
import type { Orcado } from "../painel-presidencia";
export type LinhaExecutiva={receita:number;despesa:number;receitaPrevista:number;comprometido:number;previsto:number;recebido:number;pago:number;orcado:number|null};
const zero=():LinhaExecutiva=>({receita:0,despesa:0,receitaPrevista:0,comprometido:0,previsto:0,recebido:0,pago:0,orcado:null});
const soma=(x:number,y:number)=>Math.round((x+y)*100)/100;
function agregar(l:LinhaExecutiva,m:Movimento){
  const k=m.tipo==="receita"?(m.estagio==="previsto"?"receitaPrevista":"receita"):m.estagio==="pedido"?"comprometido":m.estagio==="previsto"?"previsto":"despesa";
  l[k]=soma(l[k],m.valor);
  if(m.estagio==="realizado"){const c=m.tipo==="receita"?"recebido":"pago";l[c]=soma(l[c],m.valor);}
}
/** Resultado documental: títulos em aberto + baixas + notas recebidas. Pedidos não faturados e previsões ficam à parte. */
export function consolidarExecutivo(movs:Movimento[],orcados:Orcado[],de:string,ate:string,hoje:string){
 const total=zero(),centros=new Map<string,LinhaExecutiva>(),naturezas=new Map<string,LinhaExecutiva>(),meses=new Map<string,LinhaExecutiva>();
 const obter=(map:Map<string,LinhaExecutiva>,k:string|null)=>{const key=k??"";let x=map.get(key);if(!x){x=zero();map.set(key,x);}return x};
 for(const m of movs) if(m.competencia.slice(0,7)>=de&&m.competencia.slice(0,7)<=ate){
  for(const linha of [total,obter(centros,m.centro_custo_id),obter(naturezas,m.natureza_id),obter(meses,m.competencia.slice(0,7))]) agregar(linha,m);
 }
 for(const o of orcados) if(o.competencia.slice(0,7)>=de&&o.competencia.slice(0,7)<=ate){
  for(const linha of [total,obter(centros,o.centro_custo_id),obter(naturezas,o.natureza_id),obter(meses,o.competencia.slice(0,7))]) linha.orcado=soma(linha.orcado??0,o.valor);
 }
 const caixa={recebido:0,pago:0};
 const vencimentos={pagar:[0,0,0,0],receber:[0,0,0,0]};
 for(const m of movs) if(m.data_fluxo){
  if(m.estagio==="realizado"&&m.data_fluxo<=hoje&&m.data_fluxo.slice(0,7)>=de&&m.data_fluxo.slice(0,7)<=ate){const k=m.tipo==="receita"?"recebido":"pago";caixa[k]=soma(caixa[k],m.valor);}
  if(m.estagio==="titulo_aberto"){
    const dias=Math.round((Date.parse(m.data_fluxo+"T12:00:00Z")-Date.parse(hoje+"T12:00:00Z"))/86400000);
    const i=dias<0?0:dias<=7?1:dias<=30?2:3;const k=m.tipo==="despesa"?"pagar":"receber";vencimentos[k][i]=soma(vencimentos[k][i],m.valor);
  }
 }
 return {total,centros:[...centros],naturezas:[...naturezas],meses:[...meses].sort(([a],[b])=>a.localeCompare(b)),caixa,vencimentos,
  temDados:movs.some(m=>m.competencia.slice(0,7)>=de&&m.competencia.slice(0,7)<=ate),temCaixa:movs.some(m=>m.estagio==="realizado"&&m.data_fluxo&&m.data_fluxo<=hoje&&m.data_fluxo.slice(0,7)>=de&&m.data_fluxo.slice(0,7)<=ate)};
}
