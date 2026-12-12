import "server-only";
import { podeLegado } from "./escopo-legado";
import type { Usuario } from "../auth";
import { idsEntidades } from "../entidades";
import { query } from "../db";
import { exigirGerencial,movimentos,nomesCadastro } from "./gerencial";
import { temporadaFinanceira } from "./temporadas";
import { consolidarExecutivo } from "@/lib/finance/executivo";
import type { Orcado } from "@/lib/painel-presidencia";
import { hojeBR } from "@/lib/periodo";
import { resumoMeses } from "../folha/consultas";
export async function financeiroExecutivo(u:Usuario,sp:{temporada?:string;mes?:string;entidade?:string;centro?:string}){
 exigirGerencial(u,"ver");
 const [t,ents,n]=await Promise.all([temporadaFinanceira({temporada:typeof sp.temporada==="string"?sp.temporada:undefined}),idsEntidades(u),nomesCadastro()]);
 if(sp.entidade&&!ents.includes(sp.entidade))throw new Error("Entidade fora do seu acesso.");
 const entidade=sp.entidade||null;
 const centro=n.centros.has(sp.centro??"")?sp.centro!:null;
 const escopo=entidade?[entidade]:ents;
 const mes=typeof sp.mes==="string"&&/^(0[1-9]|1[0-2])$/.test(sp.mes)?sp.mes:null;
 const de=mes?t.ano+"-"+mes:t.ano+"-01",ate=mes?de:t.ano+"-12";
 const [ms,orc]=await Promise.all([movimentos(),query<Orcado>("SELECT centro_custo_id,natureza_id,competencia::text,valor::float valor FROM fin_orcamento WHERE entidade_id=ANY($1::uuid[]) AND competencia BETWEEN $2::date AND $3::date AND ($4::uuid IS NULL OR centro_custo_id=$4)",[escopo,de+"-01",ate+"-01",centro])]);
 const m=ms.filter(x=>x.entidade_id&&escopo.includes(x.entidade_id)&&(!centro||x.centro_custo_id===centro));
 const r=consolidarExecutivo(m,orc,de,ate,hojeBR().iso);
 const folhaDisponivel=!centro&&!entidade&&await podeLegado(u)&&n.listas.entidades.some(e=>e.nome==="CRAC"&&escopo.includes(e.id));
 const folha=folhaDisponivel?(await resumoMeses(t.ano)).filter(x=>x.competencia>=de&&x.competencia<=ate):null;
 return {...r,t,mes,entidade,centro,de,ate,folha,entidades:n.listas.entidades.filter(e=>ents.includes(e.id)),centrosDisponiveis:n.listas.centros,
 gruposCentro:r.centros.map(([id,l])=>({nome:n.centros.get(id)??"Sem centro de custo",...l})).sort((a,b)=>b.despesa+b.comprometido+b.previsto-a.despesa-a.comprometido-a.previsto),
 gruposNatureza:r.naturezas.map(([id,l])=>({nome:n.naturezas.get(id)??"Sem natureza financeira",...l})).sort((a,b)=>b.receita+b.despesa-a.receita-a.despesa),
 origens:m.filter(x=>x.competencia.slice(0,7)>=de&&x.competencia.slice(0,7)<=ate)};
}
