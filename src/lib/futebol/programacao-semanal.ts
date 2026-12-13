import { z } from "zod";
import { addDias, segundaDe } from "./microciclo";

export const PERIODOS = ["manha", "tarde", "noite"] as const;
export type Periodo = typeof PERIODOS[number];
export const NOMES_PERIODOS: Record<Periodo,string> = {manha:"Manhã",tarde:"Tarde",noite:"Noite"};
export const TIPOS = ["apresentacao","refeicao","reuniao","preparacao","recuperacao","folga","viagem","outro"] as const;
export type TipoManual = typeof TIPOS[number];
export type Tipo = TipoManual | "treino" | "jogo";
export const CATEGORIAS: Record<Tipo,{label:string;cor:string;rgb:[number,number,number]}> = {
 apresentacao:{label:"Apresentação",cor:"#23659a",rgb:[35,101,154]},
 refeicao:{label:"Alimentação",cor:"#a06422",rgb:[160,100,34]},
 reuniao:{label:"Reunião",cor:"#7356a8",rgb:[115,86,168]},
 preparacao:{label:"Preparação",cor:"#2675a8",rgb:[38,117,168]},
 treino:{label:"Treino",cor:"#147da1",rgb:[20,125,161]},
 jogo:{label:"Partida",cor:"#183b69",rgb:[24,59,105]},
 recuperacao:{label:"Recovery",cor:"#137c63",rgb:[19,124,99]},
 folga:{label:"Folga",cor:"#697989",rgb:[105,121,137]},
 viagem:{label:"Deslocamento",cor:"#9a4c23",rgb:[154,76,35]},
 outro:{label:"Atividade",cor:"#596779",rgb:[89,103,121]},
};
export type ItemProgramacao = {id:string;data:string;periodo:Periodo;horario:string|null;horario_texto:string|null;tipo:Tipo;titulo:string;local:string|null;observacao:string|null;origem:"manual"|"sessao"|"jogo";versao:number;status:string|null};
export type DiaProgramacao = {data:string;itens:ItemProgramacao[]};
export function dataValida(v:unknown):v is string {
 if(typeof v!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(v)||v<"2000-01-01"||v>"2100-12-31")return false;
 const d=new Date(v+"T12:00:00Z");return !Number.isNaN(d.getTime())&&d.toISOString().slice(0,10)===v;
}
export function inicioSemana(v:unknown,hoje:string){return segundaDe(dataValida(v)?v:hoje);}
export function periodoDoHorario(h:string|null):Periodo {
 if(!h)return "manha";const n=Number(h.slice(0,2));return n<12?"manha":n<18?"tarde":"noite";
}
export const horarioExibido = (i:Pick<ItemProgramacao,"horario"|"horario_texto"|"tipo">) => i.horario || i.horario_texto || (i.tipo==="folga"?"":"A definir");
export const semanaDias=(inicio:string)=>Array.from({length:7},(_,i)=>addDias(inicio,i));
export function organizarSemana(inicio:string,itens:ItemProgramacao[]):DiaProgramacao[]{
 return semanaDias(inicio).map(data=>({data,itens:itens.filter(i=>i.data===data).sort((a,b)=>PERIODOS.indexOf(a.periodo)-PERIODOS.indexOf(b.periodo)||(a.horario??"99:99").localeCompare(b.horario??"99:99"))}));
}
const txt=(max:number)=>z.string().trim().max(max).transform(v=>v||null);
export const EntradaProgramacao=z.object({
 id:z.union([z.literal(""),z.string().uuid()]), versao:z.coerce.number().int().min(0),
 chave_envio:z.string().uuid(), inicio:z.string().refine(dataValida),
 datas:z.array(z.string().refine(dataValida)).min(1).max(7),
 periodo:z.enum(PERIODOS), horario:z.union([z.literal(""),z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)]).transform(v=>v||null),
 horario_texto:txt(40),tipo:z.enum(TIPOS),titulo:z.string().trim().min(2).max(90),local:txt(100),observacao:txt(180),
}).superRefine((v,c)=>{
 if(segundaDe(v.inicio)!==v.inicio||v.datas.some(d=>d<v.inicio||d>addDias(v.inicio,6))||new Set(v.datas).size!==v.datas.length)
 c.addIssue({code:"custom",path:["datas"],message:"Selecione dias da mesma semana, sem repetir."});
 if(v.id&&(v.datas.length!==1||v.versao<1))c.addIssue({code:"custom",path:["datas"],message:"Edite uma atividade por vez."});
 if(v.horario&&v.horario_texto)c.addIssue({code:"custom",path:["horario_texto"],message:"Informe horário fixo ou referência, não ambos."});
});
export type EntradaProgramacao = z.infer<typeof EntradaProgramacao>;
