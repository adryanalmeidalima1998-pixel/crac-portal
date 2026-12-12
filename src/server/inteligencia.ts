import "server-only";
import type { Usuario } from "./auth";
import { relatorioClube } from "./relatorios-clube";
import { interpretarPergunta,localizarTela } from "@/lib/inteligencia";
import { modulosDo } from "@/lib/modulos";
import type { SecaoClube } from "@/lib/relatorios-clube";
import { data } from "@/lib/format";
export type RespostaInteligencia={mensagem:string;secoes:SecaoClube[];atalho?:{href:string;label:string};sugestoes?:string[]};
export async function consultarInteligencia(u:Usuario,pergunta:string):Promise<RespostaInteligencia>{
 const q=pergunta.trim();if(q.length<3||q.length>400)return {mensagem:"Digite uma pergunta de 3 a 400 caracteres.",secoes:[]};
 const intent=interpretarPergunta(q),telas=modulosDo(u.perfil).flatMap(m=>m.grupos.flatMap(g=>g.telas.filter(t=>!t.breve)));
 const tela=localizarTela(q,telas);
 if(intent.abrir&&tela)return {mensagem:"Encontrei uma tela disponível para seu perfil. Abra pelo atalho abaixo; nenhuma operação será gravada automaticamente.",secoes:[],atalho:{href:tela.href,label:tela.label}};
 if(!intent.secao){return {mensagem:"Ainda não reconheci essa consulta. Posso localizar telas e consultar indicadores cadastrados nos departamentos. Reformule com o assunto desejado.",secoes:[],sugestoes:["Quais são minhas pendências?","Qual a programação da semana?","Gerar relatório consolidado"]};}
 const r=await relatorioClube(u,intent.ano,intent.secao==="todos"?undefined:[intent.secao]);
 if(!r.secoes.length)return {mensagem:"Não há uma fonte autorizada para esse assunto no seu acesso. Consulte as áreas disponíveis no menu.",secoes:[]};
 const anoAviso=intent.ano&&intent.ano!==String(r.ano)?" A temporada solicitada não está cadastrada; usei a temporada vigente.":"";
 const mensagem=intent.secao==="todos"?"Segue o panorama das áreas autorizadas. Verifique as referências, pois alguns indicadores são da posição atual.":r.secoes.some(s=>s.indisponivel)?"A fonte não pôde ser consultada agora. Nenhum valor foi estimado.":"Consulta realizada nas fontes do portal em "+data(r.hoje)+". Os indicadores abaixo refletem os registros existentes.";
 return {mensagem:mensagem+anoAviso,secoes:r.secoes,atalho:intent.secao==="todos"?{href:"/relatorios/consolidado?temporada="+r.ano,label:"Relatório consolidado"}:{href:r.secoes[0].href,label:r.secoes[0].titulo}};
}
