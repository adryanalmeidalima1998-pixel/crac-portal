import { IDS,type FerramentaId,idValido } from "./catalogo";
export const normalizar=(s:string)=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9\s]/g," ").replace(/\s+/g," ").trim();
export type Vetor=Record<string,number>;
export type Modelo={versao:string;limiar:number;margem:number;idf:Vetor;centros:Record<string,Vetor>;treino:number;metricas:{calibracao:Metricas;teste:Metricas}};
export type Metricas={n:number;acertos:number;aceitos:number;rejeitados:number;errosRota:number;desconhecidos:number;desconhecidosAceitos:number;precisao:number;recall:number;f1:number;porIntencao:Record<string,{n:number;precisao:number;recall:number;f1:number}>};
export function features(text:string):Vetor{
 const words=normalizar(text).split(" ").filter(w=>w&&!/^\d+$/.test(w));
 const f:Vetor=Object.create(null); const add=(k:string,v:number)=>{f[k]=(f[k]??0)+v};
 for(let i=0;i<words.length;i++){const w=words[i];add("w:"+w,1.8);if(i>0)add("b:"+words[i-1]+" "+w,1.1);
  const c="^"+w+"$";for(let j=0;j<c.length-2;j++)add("c:"+c.slice(j,j+3),.38);
 }
 return f;
}
export function vetor(text:string,idf:Vetor):Vetor{
 const f=features(text),v:Vetor=Object.create(null);let n=0;
 for(const [k,x] of Object.entries(f)){if(!Object.hasOwn(idf,k))continue;const y=Math.log1p(x)*idf[k];v[k]=y;n+=y*y;}
 n=Math.sqrt(n);if(n)for(const k of Object.keys(v))v[k]/=n;return v;
}
export function classificar(text:string,m:Modelo){
 const v=vetor(text,m.idf);
 const ranking=IDS.filter(id=>m.centros[id]).map(id=>({id,pontos:Object.entries(v).reduce((s,[k,x])=>s+x*(Object.hasOwn(m.centros[id],k)?m.centros[id][k]:0),0)})).sort((a,b)=>b.pontos-a.pontos);
 const [a,b]=ranking;const margem=a?(a.pontos-(b?.pontos??0)):0;
 return {ranking,aceito:!!a&&a.pontos>=m.limiar&&margem>=m.margem,id:a?.id??null,margem};
}
export function modeloValido(m:Modelo){return m&&typeof m.versao==="string"&&IDS.every(id=>Object.hasOwn(m.centros,id))&&Object.keys(m.centros).every(idValido);}
