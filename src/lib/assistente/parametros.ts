import { z } from "zod";
import { normalizar } from "./modelo";
import { segundaDe,addDias } from "../futebol/microciclo";
import { dataValida } from "../rh";
export const EntradaAssistente=z.object({pergunta:z.string().trim().min(3).max(400),pagina:z.string().max(240).optional(),inicio:z.string().max(10).optional(),anterior:z.string().max(60).optional(),escolha:z.string().max(60).optional()});
export type Entrada=z.infer<typeof EntradaAssistente>;
export const PrefillRequisicao=z.object({produto:z.string().trim().min(2).max(100).regex(/^[\p{L}\p{N} .(),/-]+$/u),quantidade:z.coerce.number().positive().max(100000).refine(n=>Math.round(n*1000)===n*1000),unidade:z.enum(["un","cx","kg","l","pct","par","m"]),finalidade:z.literal("proximo_jogo").optional()});
export type Prefill=z.infer<typeof PrefillRequisicao>;
export function extrairRequisicao(q:string):Prefill|undefined{
 // Apenas uma quantidade, unidade explícita e item; nunca adivinhar preço, área ou fornecedor.
 if(/\b(e mais|al[eé]m de|ou|[0-9]+\s*\+|e\s+\d+)\b/i.test(q))return;
 const m=q.match(/\b(\d{1,6}(?:[,.]\d{1,3})?)\s+(caixas?|cx|unidades?|un|kg|quilos?|litros?|l|pacotes?|pares?|metros?)\s+(?:de\s+)?([^\d:;!?\n]{2,100}?)(?=\s+(?:para|pra|pro|no|na|até|ate)\b|[.!?]|$)/iu);
 if(!m)return;
 const unidade=normalizar(m[2]);const u=/^(caixa|cx)/.test(unidade)?"cx":/^(kg|quilo)/.test(unidade)?"kg":/^(litro|l$)/.test(unidade)?"l":unidade.startsWith("pacote")?"pct":unidade.startsWith("par")?"par":unidade.startsWith("metro")?"m":"un";
 const r=PrefillRequisicao.safeParse({produto:m[3].trim(),quantidade:Number(m[1].replace(",",".")),unidade:u,finalidade:/proxim[oa]\s+jogo/.test(normalizar(q))?"proximo_jogo":undefined});
 return r.success?r.data:undefined;
}
const meses=["janeiro","fevereiro","marco","abril","maio","junho","julho","agosto","setembro","outubro","novembro","dezembro"];
export function parametros(q:string,hoje:string,inicioAtual?:string){
 const n=normalizar(q),ano=n.match(/\b20\d{2}\b/)?.[0];
 let ref=hoje;
 const d=q.match(/\b(\d{2})\/(\d{2})\/(20\d{2})\b/);const iso=q.match(/\b20\d{2}-\d{2}-\d{2}\b/)?.[0]??(d?d[3]+"-"+d[2]+"-"+d[1]:undefined);
 if(iso&&dataValida(iso))ref=iso;
 const base=inicioAtual&&dataValida(inicioAtual)?inicioAtual:hoje;
 if(/proxima semana|semana que vem|semana seguinte/.test(n))ref=addDias(base,7);
 if(/semana anterior|semana passada/.test(n))ref=addDias(base,-7);
 const semana=segundaDe(ref);
 let mes:number=Number(hoje.slice(5,7))-1,year=Number(ano??hoje.slice(0,4));
 const idx=meses.findIndex(m=>new RegExp("\\b"+m+"\\b").test(n));
 const periodoMensal=idx!==-1||/\b(mes|mensal)\b/.test(n);
 if(idx!==-1)mes=idx;
 if(/proximo mes|mes que vem/.test(n))mes++;
 if(/mes passado|mes anterior/.test(n))mes--;
 const de=new Date(Date.UTC(year,mes,1)).toISOString().slice(0,10),ate=new Date(Date.UTC(year,mes+1,0)).toISOString().slice(0,10);
 const numero=q.match(/\b(?:[A-Z]{2,8}[-/]?\d{2,4}[-/]\d{1,10}|[A-Z]{2,8}-\d{2,12}|[0-9a-f]{8}-[0-9a-f-]{27})\b/i)?.[0]??q.match(/\b(?:n[ºo°.]|numero|número)\s*(\d{1,12})\b/i)?.[1];
 const status=/aguardando aprovacao|pendentes?/.test(n)?"aguardando_aprovacao":/reprovad|recusad/.test(n)?"recusado":/cancelad/.test(n)?"cancelado":/aprovad/.test(n)?"aprovado":/rascunho/.test(n)?"rascunho":/enviad/.test(n)?"enviado":undefined;
 return {ano,iso,semana,semanaFim:addDias(semana,6),mesDe:de,mesAte:ate,periodoMensal,numero,status,tipoDocumento:/\brequisic/.test(n)?"requisicao":/\bpedido/.test(n)?"pedido":/\bcontrato/.test(n)?"contrato":/\bminuta/.test(n)?"minuta":/\btitulo/.test(n)?"titulo":undefined,categoriaDespesa:["transporte","hospedagem","alimentacao","salarios","seguranca","manutencao","material"].find(x=>n.split(" ").includes(x)),departamento:["financeiro","compras","juridico","futebol","saude","nutricao","cozinha","estoque","rh","comercial","patrimonio","scouting","fisiologia"].find(x=>n.split(" ").includes(x)),requisicao:extrairRequisicao(q)};
}
export function nomeBuscado(q:string,tipo:"atleta"|"funcionario"){
 const re=tipo==="atleta"?/\b(?:atleta|jogador|do jogador|do atleta)\s+(?:chamado\s+|de\s+)?(.+)$/iu:/\b(?:funcion[aá]rio|colaborador)\s+(?:chamado\s+|de\s+)?(.+)$/iu;
 const m=q.match(re);if(!m)return;
 const s=m[1].replace(/[?!.]+$/,"").trim();
 if(s.length<2||s.length>80||/^(pelo nome|no elenco|exemplo|individual|cadastrado|do clube|cl[ií]nico|por id|em tratamento)$/i.test(s)||!/^[-'\p{L}\p{N} .]+$/u.test(s))return;
 return s;
}
export function rotaParam(rota:string,ps:Record<string,string|undefined>){const [path,qs]=rota.split("?");const out=new URLSearchParams(qs);for(const [k,v] of Object.entries(ps))if(v)out.set(k,v);return path+(out.size?"?"+out.toString():"");}
