export const centavos=(v:number|string)=>Math.round(Number(v)*100);
export type PesoFonte={id:string;restante:number};
/** Distribui um total inteiro em centavos sem ultrapassar a capacidade de cada linha. */
export function repartirCentavos(total:number,linhas:PesoFonte[]){
 const soma=linhas.reduce((a,x)=>a+x.restante,0);
 if(!Number.isSafeInteger(total)||total<0||total>soma||linhas.some(x=>!Number.isSafeInteger(x.restante)||x.restante<0))throw new Error("Rateio insuficiente ou inválido.");
 if(!total)return linhas.map(x=>({id:x.id,valor:0}));
 const r=linhas.map(x=>{const n=BigInt(total)*BigInt(x.restante),d=BigInt(soma);return {id:x.id,valor:Number(n/d),resto:n%d}});
 let falta=total-r.reduce((a,x)=>a+x.valor,0);
 for(const x of [...r].sort((a,b)=>a.resto===b.resto?a.id.localeCompare(b.id):a.resto>b.resto?-1:1)){if(!falta)break;x.valor++;falta--;}
 return r.map(({id,valor})=>({id,valor}));
}
export function saldoFonte(liberado:number,rendimento:number,pago:number,restituido:number){return liberado+rendimento-pago-restituido;}
