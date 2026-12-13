import "server-only";
import { cache } from "react";
import type { Usuario } from "./auth";
import type { Pendencia } from "./pendencias";
import { hojeBR } from "@/lib/periodo";
import { addDias,ddmm } from "@/lib/futebol/microciclo";
import { semanaPainel,resumirBemEstar } from "@/lib/futebol/home-comissao";
import { minhasEquipes } from "./futebol/elenco";
import { disponibilidade } from "./saude/disponibilidade";
import { bemEstarDoDia } from "./fisiologia/bemestar";
import { atualizarFormularioCrac } from "./fisiologia/formulario-crac";
import { programacaoSemanal } from "./futebol/programacao-semanal";
import { query } from "./db";

const fonte = async<T>(fn:()=>Promise<T>):Promise<T|null>=>{try{return await fn();}catch{return null;}};

export const dadosComissao=cache(async (u:Usuario,atualizar=false)=>{
 if(u.perfil!=="comissao"||u.trocar_senha)return null;
 const hoje=hojeBR().iso,inicio=semanaPainel(hoje),fim=addDias(inicio,6);
 const equipes=await fonte(()=>minhasEquipes(u));
 // Comissão vinculada à base consulta apenas as suas equipes. Rotina profissional é compartilhada.
 const pro=equipes?.find(e=>e.codigo==="PRO")??null;
 const filtro=pro?.id??null;
 const [dm,linhas,semana]=await Promise.all([
   equipes?.length?fonte(()=>disponibilidade(u,{equipe:filtro})):Promise.resolve(null),
   equipes?.length?fonte(async()=>{if(atualizar)await atualizarFormularioCrac(u).catch(()=>null);return bemEstarDoDia(u,hoje,filtro);}):Promise.resolve(null),
   fonte(()=>programacaoSemanal(u,inicio)),
 ]);
 const bem=dm!==null&&linhas!==null?resumirBemEstar(dm,linhas):null;
 const acompanhamento=dm&&dm.length?await fonte(async()=> (await query<{atletas:number;tratamento:number;recovery:number;manutencao:number}>(`SELECT count(DISTINCT atleta_id)::int atletas,count(*) FILTER(WHERE status='Tratamento' OR status IS NULL)::int tratamento,count(*) FILTER(WHERE status='Recovery')::int recovery,count(*) FILTER(WHERE status='Manutenção')::int manutencao FROM dm_cases WHERE atleta_id=ANY($1::int[])`,[dm.map(a=>a.atleta_id)]))[0]):null;
 const dataUltima=bem&&bem.pre===0&&dm?.length?await fonte(async()=> (await query<{data:string|null}>(`SELECT max(data)::text data FROM fis_bem_estar_consulta WHERE momento='pre' AND atleta_id=ANY($1::int[]) AND data<=$2`,[dm.map(a=>a.atleta_id),hoje]))[0]?.data??null):null;
 const sincronia=process.env.CRAC_BEM_ESTAR_TSV?await fonte(async()=> (await query<{erro:boolean;sincronizado_em:string|null}>(`SELECT erro,to_char(sincronizado_em AT TIME ZONE 'America/Sao_Paulo','DD/MM HH24:MI') sincronizado_em FROM fis_bem_estar_crac_sincronia WHERE id`))[0]??null):null;
 const alertas:Pendencia[]=[];
 const dmHref="/saude/disponibilidade"+(filtro?"?equipe="+filtro:"");
 const bemHref="/fisiologia/bem-estar?data="+hoje+(filtro?"&equipe="+filtro:"");
 const semanaHref="/futebol/programacao?inicio="+inicio;
 if(dm){
  const fora=dm.filter(a=>a.situacao==="indisponivel"),restritos=dm.filter(a=>a.situacao==="restrito");
  if(fora.length)alertas.push({id:"comissao-dm-fora",titulo:"Atletas indisponíveis",detalhe:fora.map(a=>a.nome).join(" · "),qtd:fora.length,href:dmHref,modulo:"Saúde",nivel:"alerta"});
  if(restritos.length)alertas.push({id:"comissao-dm-restritos",titulo:"Atletas treinando com restrição",detalhe:restritos.map(a=>a.nome).join(" · "),qtd:restritos.length,href:dmHref,modulo:"Saúde",nivel:"atencao"});
  const atrasados=dm.filter(a=>a.situacao!=="disponivel"&&a.previsao_retorno&&a.previsao_retorno<hoje);
  if(atrasados.length)alertas.push({id:"comissao-dm-retorno",titulo:"Previsão de retorno vencida",detalhe:atrasados.map(a=>a.nome).join(" · "),qtd:atrasados.length,href:dmHref,modulo:"Saúde",nivel:"atencao"});
 }
 if(bem){
  if(bem.criticos.length)alertas.push({id:"comissao-bem-critico",titulo:"Prontidão crítica hoje",detalhe:bem.criticos.map(a=>a.nome).join(" · "),qtd:bem.criticos.length,href:bemHref,modulo:"Fisiologia",nivel:"alerta"});
  if(bem.atencao.length)alertas.push({id:"comissao-bem-atencao",titulo:"Prontidão requer atenção",detalhe:bem.atencao.map(a=>a.nome).join(" · "),qtd:bem.atencao.length,href:bemHref,modulo:"Fisiologia",nivel:"atencao"});
  if(bem.respondeu>0&&bem.pendentes.length)alertas.push({id:"comissao-bem-pendentes",titulo:"Pré-treino sem resposta",detalhe:`${bem.pendentes.length} atletas elegíveis ainda sem registro de pré-treino hoje.`,qtd:bem.pendentes.length,href:bemHref,modulo:"Fisiologia",nivel:"atencao"});
 }
 if(semana&&semana.dias.every(d=>!d.itens.length))alertas.push({id:"comissao-programacao-vazia",titulo:"Programação semanal a definir",detalhe:`Nenhuma atividade cadastrada para ${ddmm(inicio)} a ${ddmm(fim)}.`,qtd:1,href:semanaHref,modulo:"Futebol",nivel:"atencao"});
 return {hoje,inicio,fim,escopo:equipes?.length?(pro?.nome??equipes.map(e=>e.nome).join(", ")):null,dm,bem,dataUltima,semana,dmHref,bemHref,semanaHref,alertas,sincronia,acompanhamento};
});
export type DadosComissao=NonNullable<Awaited<ReturnType<typeof dadosComissao>>>;
