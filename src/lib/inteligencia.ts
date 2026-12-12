import { classificar,normalizar } from "./assistente/modelo";
import { MODELO_PADRAO } from "./assistente/modelos";
import { FERRAMENTAS } from "./assistente/catalogo";
export { normalizar };
export function interpretarPergunta(pergunta:string){
 const c=classificar(pergunta,MODELO_PADRAO),f=c.id?FERRAMENTAS[c.id]:null;
 return {secao:f?.secao??(c.id==="disponibilidade"?"futebol":null),ano:normalizar(pergunta).match(/\b20\d{2}\b/)?.[0],abrir:!!f?.rota&&f.modo!=="consulta"};
}
export function localizarTela(pergunta:string,telas:{href:string;label:string}[]){
 const c=classificar(pergunta,MODELO_PADRAO),f=c.aceito&&c.id?FERRAMENTAS[c.id]:null;
 return f?.rota?telas.find(t=>t.href===f.rota)??null:null;
}
