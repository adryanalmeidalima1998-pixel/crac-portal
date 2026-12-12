import {z} from "zod";
import type {Perfil} from "../permissoes";
export const podeCustoAtleta=(p:Perfil)=>p==="admin"||p==="presidencia";
export const podeNutriAtleta=(p:Perfil)=>p==="admin"||p==="presidencia"||p==="nutricao"||p==="saude";
export const PARTICIPACOES={titular:"Titular",reserva_utilizado:"Reserva utilizado",reserva_nao_utilizado:"Reserva não utilizado",nao_relacionado:"Não relacionado"} as const;
export const Participacao=z.object({atleta_id:z.number().int().positive().max(2147483647),situacao:z.enum(["titular","reserva_utilizado","reserva_nao_utilizado","nao_relacionado"]),minutos:z.number().int().min(0).max(180),gols:z.number().int().min(0).max(50).nullable(),assistencias:z.number().int().min(0).max(50).nullable()}).refine(x=>["titular","reserva_utilizado"].includes(x.situacao)?x.minutos>0:x.minutos===0&&(x.gols??0)===0&&(x.assistencias??0)===0,{message:"Quem jogou precisa ter minutos positivos; quem não jogou não pode ter minutos, gols ou assistências."});
export type Participacao=z.infer<typeof Participacao>;
export const Porcao=z.object({atleta_id:z.number().int().positive().max(2147483647),porcoes:z.number().int().min(0).max(10)});
export type Porcao=z.infer<typeof Porcao>;
export const centavos=(x:number)=>Math.round(x*100)/100;
export function custoPorMinuto(remuneracao:number|null,minutos:number|null){return remuneracao!=null&&minutos!=null&&minutos>0?centavos(remuneracao/minutos):null}
export function custoPorRefeicao(custos:(number|null)[],servidas:number){return servidas>0&&custos.length&&custos.every(x=>x!==null)?centavos(custos.reduce<number>((n,x)=>n+(x??0),0)/servidas):null}
export function somaConhecida(v:(number|null)[]){return v.length&&v.every(x=>x!==null)?centavos(v.reduce<number>((n,x)=>n+(x??0),0)):null}
export type FolhaAtleta={id:string;mes:string;remuneracao:number|null;componentes:Record<string,number>;a_pagar:number|null;fechado:boolean};
export type MinutagemAtleta={jogo_id:string;data:string;adversario:string;competicao:string|null;situacao:keyof typeof PARTICIPACOES;minutos:number;gols:number|null;assistencias:number|null};
export function indicadoresAtleta(folhas:FolhaAtleta[],jogos:MinutagemAtleta[],esperados:{data:string;jogo_id:string}[],mes:string){
 const linhas=folhas.filter(x=>x.mes===mes),j=jogos.filter(x=>x.data.startsWith(mes)),e=esperados.filter(x=>x.data.startsWith(mes));
 const remun=somaConhecida(linhas.map(x=>x.remuneracao)),minutos=j.length?j.reduce((n,x)=>n+x.minutos,0):null;
 // Only show efficiency when every eligible completed game in the month has been accounted for.
 const ids=new Set(j.map(x=>x.jogo_id)),cobertura=e.length>0&&e.every(x=>ids.has(x.jogo_id));
 const partidas=j.filter(x=>x.minutos>0).length;
 const temporadaMin=jogos.length?jogos.reduce((n,x)=>n+x.minutos,0):null;
 return {remun,minutos,partidas,cobertura,registrados:j.length,esperados:e.length,custoMinuto:cobertura?custoPorMinuto(remun,minutos):null,custoJogo:cobertura&&partidas>0&&remun!==null?centavos(remun/partidas):null,temporadaMin,temporadaJogos:jogos.filter(x=>x.minutos>0).length,temporadaTitulares:jogos.filter(x=>x.situacao==="titular").length,gols:somaConhecida(jogos.filter(x=>x.minutos>0).map(x=>x.gols)),assistencias:somaConhecida(jogos.filter(x=>x.minutos>0).map(x=>x.assistencias)),remuneracaoTemporada:somaConhecida(folhas.map(x=>x.remuneracao)),componentes:linhas.reduce<Record<string,number>>((r,x)=>{for(const [k,v] of Object.entries(x.componentes??{}))r[k]=(r[k]??0)+Number(v);return r},{})};
}
