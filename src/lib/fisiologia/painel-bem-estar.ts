import type { Faixa } from "./regras";
import { DOMINIOS_CRAC, type ProntidaoCrac } from "./formulario-crac";
export type LinhaPainel = {atleta_id:number;pre:{nota:number|null;faixa:Faixa|null;crac:ProntidaoCrac|null;sono:number|null;horas_sono:number|null;recuperacao:number|null;urina:number|null;dor:number|null}|null;pos:{pse:number|null;duracao_min:number|null;carga:number|null}|null};
const numeros=(xs:(number|null|undefined)[])=>xs.filter((x):x is number=>typeof x==="number"&&Number.isFinite(x));
const media=(xs:(number|null|undefined)[])=>{const a=numeros(xs);return a.length?a.reduce((s,x)=>s+x,0)/a.length:null;};
export function resumoBemEstar(linhas:LinhaPainel[],elegiveis:number[]|null,detalhe:boolean){
 const pre=linhas.filter(l=>l.pre!=null),pos=linhas.filter(l=>l.pos!=null),notas=pre.filter(l=>l.pre?.nota!=null),cargas=numeros(pos.map(l=>l.pos?.carga));
 const idsPre=new Set(pre.map(l=>l.atleta_id));
 const aptos=pre.filter(l=>l.pre?.faixa==="apto").length,atencao=pre.filter(l=>l.pre?.faixa==="atencao").length,criticos=pre.filter(l=>l.pre?.faixa==="critico").length;
 const respondidos=elegiveis?elegiveis.filter(id=>idsPre.has(id)).length:null;
 const crac=detalhe?pre.filter(l=>l.pre?.crac!=null):[];
 const dominio=detalhe?DOMINIOS_CRAC.map(([chave,label])=>({label,valor:media(crac.map(l=>l.pre?.crac?.[chave])),n:numeros(crac.map(l=>l.pre?.crac?.[chave])).length})):null;
 const anterior=detalhe?pre.filter(l=>!l.pre?.crac):[];
 const legado=detalhe?[{label:"Sono",valor:media(anterior.map(l=>l.pre?.sono)),unidade:"/10"},{label:"Horas de sono",valor:media(anterior.map(l=>l.pre?.horas_sono)),unidade:"h"},{label:"Recuperação",valor:media(anterior.map(l=>l.pre?.recuperacao)),unidade:"/10"},{label:"Dor",valor:media(anterior.map(l=>l.pre?.dor)),unidade:"/10"}]:null;
 const dorConhecida=crac.filter(l=>l.pre?.crac?.temDor!=null);
 return {pre:pre.length,pos:pos.length,notas:notas.length,nota:media(notas.map(l=>l.pre?.nota)),aptos,atencao,criticos,incompletos:pre.length-notas.length,elegiveis:elegiveis?.length??null,respondidos,semResposta:elegiveis&&respondidos!==null?elegiveis.length-respondidos:null,pse:media(pos.map(l=>l.pos?.pse)),duracao:media(pos.map(l=>l.pos?.duracao_min)),cargaMedia:media(cargas),cargaTotal:cargas.length?cargas.reduce((a,b)=>a+b,0):null,dadosPse:numeros(pos.map(l=>l.pos?.pse)).length,dadosDuracao:numeros(pos.map(l=>l.pos?.duracao_min)).length,dadosCarga:cargas.length,dominio,legado,dor:detalhe?(dorConhecida.length?dorConhecida.filter(l=>l.pre?.crac?.temDor===true).length:null):null,urina:detalhe?media(pre.map(l=>l.pre?.crac?.urina??l.pre?.urina)):null};
}
