import { mkdirSync,readFileSync,writeFileSync,readdirSync,existsSync } from "node:fs";
import { resolve } from "node:path";
import { treino,calibracao,teste,type Exemplo } from "../treinamento/assistente/exemplos";
import { IDS,idValido } from "../src/lib/assistente/catalogo";
import { features,vetor,classificar,normalizar,type Modelo,type Metricas,type Vetor } from "../src/lib/assistente/modelo";
const v=process.argv[2]??"v1";
if(!/^v[0-9]+(?:_[0-9]+)?$/.test(v))throw Error("Versão: v1, v2 ou v2_1.");
const destino=resolve("src/lib/assistente/modelos",v+".json");
if(existsSync(destino))throw Error("Versão já existente. Use um novo identificador para preservar o histórico.");
const extras:Exemplo[]=process.argv[3]?JSON.parse(readFileSync(process.argv[3],"utf8")):[];
if(!Array.isArray(extras)||extras.length>10000||extras.some(x=>!idValido(x.intencao)||typeof x.texto!=="string"||x.texto.length<3||x.texto.length>180||/[@]|https?:|www\.|\d{5,}|\b\d{3}[.\s]\d{3}/i.test(x.texto)||/(senha|cpf|cnpj|diagnostico|prontuario|telefone|salario de)/.test(normalizar(x.texto))))throw Error("Exemplos inválidos.");
const held=new Set([...calibracao,...teste].map(x=>normalizar(x.texto)));
const escritos=new Map<string,Exemplo>();
for(const x of [...treino,...extras]){
 const k=normalizar(x.texto);if(held.has(k))continue;
 if(escritos.has(k)&&escritos.get(k)!.intencao!==x.intencao)throw Error("Exemplos com classificações conflitantes. Corrija o conjunto antes de treinar.");
 escritos.set(k,x);
}
const exemplos=[...escritos.values()];
const df:Vetor=Object.create(null);
for(const x of exemplos)for(const k of Object.keys(features(x.texto)))df[k]=(df[k]??0)+1;
const idf:Vetor=Object.fromEntries(Object.entries(df).map(([k,n])=>[k,Math.round((1+Math.log((exemplos.length+1)/(n+1)))*1000)/1000]));
const centros:Record<string,Vetor>={};
for(const id of IDS){const c:Vetor=Object.create(null);for(const x of exemplos.filter(x=>x.intencao===id))for(const [k,y] of Object.entries(vetor(x.texto,idf)))c[k]=(c[k]??0)+y;
 // Centróide TF-IDF supervisionado, ponderado por classe e compacto.
 const top=Object.entries(c).sort((a,b)=>b[1]-a[1]).slice(0,88),norm=Math.hypot(...top.map(x=>x[1]));
 centros[id]=Object.fromEntries(top.map(([k,y])=>[k,Math.round(y/norm*10000)/10000]));
}
const usados=new Set(Object.values(centros).flatMap(Object.keys));
for(const k of Object.keys(idf))if(!usados.has(k))delete idf[k];
const m={versao:v,limiar:.2,margem:.035,idf,centros,treino:exemplos.length} as Modelo;
function avaliar(set:Exemplo[]):Metricas{
 const rows=set.map(x=>{const c=classificar(x.texto,m);return {real:x.intencao,pred:c.aceito?c.id:"desconhecido"}});
 const conhecidos=rows.filter(r=>r.real!=="desconhecido"),aceitos=rows.filter(r=>r.pred!=="desconhecido");
 const acertos=aceitos.filter(r=>r.pred===r.real).length,precisao=acertos/(aceitos.length||1),recall=acertos/(conhecidos.length||1);
 const porIntencao=Object.fromEntries(IDS.map(id=>{const n=rows.filter(r=>r.real===id).length,a=rows.filter(r=>r.real===id&&r.pred===id).length,p=a/(rows.filter(r=>r.pred===id).length||1),r=a/(n||1);return [id,{n,precisao:p,recall:r,f1:2*p*r/(p+r||1)}]}));
 return {n:rows.length,acertos,aceitos:aceitos.length,rejeitados:rows.length-aceitos.length,errosRota:aceitos.length-acertos,desconhecidos:rows.length-conhecidos.length,desconhecidosAceitos:aceitos.filter(r=>r.real==="desconhecido").length,precisao,recall,f1:2*precisao*recall/(precisao+recall||1),porIntencao};
}
let melhor=-Infinity,limiar=.2,margem=.04;
for(let l=.10;l<=.56;l+=.02)for(let g=.01;g<=.20;g+=.01){m.limiar=+l.toFixed(2);m.margem=+g.toFixed(2);const a=avaliar(calibracao);const score=a.acertos-2.5*a.errosRota-2*a.desconhecidosAceitos;if(score>melhor){melhor=score;limiar=m.limiar;margem=m.margem;}}
m.limiar=limiar;m.margem=margem;m.metricas={calibracao:avaliar(calibracao),teste:avaliar(teste)};
const dir=resolve("src/lib/assistente/modelos");mkdirSync(dir,{recursive:true});
writeFileSync(resolve(dir,v+".json"),JSON.stringify(m)+"\n");
const files=readdirSync(dir).filter(x=>/^v[0-9]+(?:_[0-9]+)?\.json$/.test(x)).sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
writeFileSync(resolve(dir,"index.ts"),files.map((x,i)=>`import m${i} from "./${x}";`).join("\n")+`\nimport type { Modelo } from "../modelo";\nexport const MODELOS:readonly Modelo[]=[${files.map((_,i)=>"m"+i).join(",")}];\nexport const MODELO_PADRAO=MODELOS[0];\n`);
console.log(JSON.stringify({...m.metricas.teste,porIntencao:undefined,treino:m.treino,limiar,margem},null,2));
for(const x of teste){const c=classificar(x.texto,m);if((c.aceito?c.id:"desconhecido")!==x.intencao)console.log(x.intencao,"=>",c.aceito?c.id:"rejeitado",c.ranking[0]?.id,c.ranking[0]?.pontos.toFixed(2),c.margem.toFixed(2),x.texto);}
