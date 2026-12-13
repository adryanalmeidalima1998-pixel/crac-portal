import { addDias,segundaDe } from "./microciclo";
import type { Faixa } from "../fisiologia/regras";
import type { Situacao } from "../saude/disponibilidade";

export function semanaPainel(hoje:string){
 const seg=segundaDe(hoje);
 return hoje===addDias(seg,6)?addDias(seg,7):seg;
}
export type EstadoAtleta = {atleta_id:number;nome:string;situacao:Situacao;previsao_retorno:string|null;atualizado_em:string|null};
export type RespostaDia = {atleta_id:number;nome:string;pre:{nota:number|null;faixa:Faixa|null}|null;pos:{pse:number|null}|null};
/** Apenas respostas de atletas ativos do escopo; treino restrito continua no denominador,
 * indisponíveis não são cobrados. Ausência não é classificação de risco. */
export function resumirBemEstar(elenco:EstadoAtleta[],linhas:RespostaDia[]){
 const ids=new Set(elenco.map(a=>a.atleta_id));
 const linhasAtivas=linhas.filter(a=>ids.has(a.atleta_id));
 const elegiveis=elenco.filter(a=>a.situacao!=="indisponivel");
 const porId=new Map(linhasAtivas.map(a=>[a.atleta_id,a]));
 const respondeu=elegiveis.filter(a=>porId.get(a.atleta_id)?.pre!=null).length;
 const criticos=linhasAtivas.filter(a=>a.pre?.faixa==="critico");
 const atencao=linhasAtivas.filter(a=>a.pre?.faixa==="atencao");
 const aptos=linhasAtivas.filter(a=>a.pre?.faixa==="apto").length;
 const incompletos=linhasAtivas.filter(a=>a.pre!=null&&a.pre.faixa==null).length;
 const pendentes=elegiveis.filter(a=>porId.get(a.atleta_id)?.pre==null).map(a=>({id:a.atleta_id,nome:a.nome}));
 return {esperados:elegiveis.length,respondeu,pendentes,criticos,atencao,aptos,incompletos,pre:linhasAtivas.filter(a=>a.pre!=null).length,pos:linhasAtivas.filter(a=>a.pos?.pse!=null).length};
}
