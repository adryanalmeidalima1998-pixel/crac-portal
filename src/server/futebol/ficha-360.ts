import "server-only";
import {query} from "../db";
import type {Usuario} from "../auth";
import {obterAtleta,minhasEquipes} from "./elenco";
import {listarTemporadas,temporadaAtual} from "../configuracao";
import {hojeBR} from "@/lib/periodo";
import {podeArea,permite} from "@/lib/permissoes";
import {podeCustoAtleta,podeNutriAtleta,indicadoresAtleta,custoPorRefeicao,somaConhecida,centavos,type FolhaAtleta,type MinutagemAtleta} from "@/lib/futebol/ficha-360";
import {idsEntidades} from "../entidades";
import {podeRH} from "@/lib/rh";
import {alojamentoAtleta} from "../alojamento";
import {disponibilidade} from "../saude/disponibilidade";
import {dataValida} from "@/lib/rh";
const safe=async<T>(fn:()=>Promise<T>):Promise<T|null>=>{try{return await fn()}catch{return null}};
export async function ficha360(u:Usuario,id:number,sp:{temporada?:string;mes?:string}={}){
 const atleta=await obterAtleta(u,id);if(!atleta)return null;
 const [ts,atual,equipes,ents]=await Promise.all([listarTemporadas(),temporadaAtual(),minhasEquipes(u),idsEntidades(u)]);
 const ano=ts.some(t=>String(t.ano)===sp.temporada)?Number(sp.temporada):atual,t=ts.find(t=>t.ano===ano);
 const de=t?.inicio??(ano-1)+"-11-01",ate=t?.fim??ano+"-10-31",h=hojeBR().iso;
 const inicioMes=de.slice(0,7),fimMes=ate.slice(0,7),hMes=h.slice(0,7);
 const mes=sp.mes&&/^\d{4}-\d{2}$/.test(sp.mes)&&dataValida(sp.mes+"-01")&&sp.mes>=inicioMes&&sp.mes<=fimMes?sp.mes:hMes>=inicioMes&&hMes<=fimMes?hMes:fimMes;
 const meses:string[]=[];for(let d=new Date(inicioMes+"-01T12:00:00Z");d.toISOString().slice(0,7)<=fimMes;d.setUTCMonth(d.getUTCMonth()+1))meses.push(d.toISOString().slice(0,7));
 const eqs=equipes.map(e=>e.id),custo=podeCustoAtleta(u.perfil),dm=podeArea(u.perfil,"dm"),nut=podeNutriAtleta(u.perfil),fis=permite(u.perfil,"sau.saude","fisiologia");
 const [folhas,jogos,esperados,saude,hist,logs,gps,avaliacoes,planos,hidratacao,sup,refeicoes,alojamento,disp,kits]=await Promise.all([
  custo?safe(()=>query<FolhaAtleta>(`SELECT i.id,to_char(m.competencia,'YYYY-MM') mes,i.remuneracao::float remuneracao,i.componentes,i.a_pagar::float a_pagar,m.fechado FROM folha_itens i JOIN folha_meses m ON m.id=i.mes_id WHERE i.atleta_id=$1 AND i.grupo='Elenco' AND NOT i.fora_do_total AND m.competencia BETWEEN date_trunc('month',$2::date)::date AND date_trunc('month',$3::date)::date ORDER BY m.competencia,i.id`,[id,de,ate])):null,
  safe(()=>query<MinutagemAtleta>(`SELECT j.id jogo_id,j.data::text,j.adversario,j.competicao,a.situacao,a.minutos,a.gols,a.assistencias FROM fut_jogo_atletas a JOIN fut_jogos j ON j.id=a.jogo_id WHERE a.atleta_id=$1 AND j.equipe_id=ANY($2::uuid[]) AND j.status='realizado' AND j.data BETWEEN $3::date AND $4::date ORDER BY j.data DESC,j.id`,[id,eqs,de,ate])),
  safe(()=>query<{jogo_id:string;data:string}>(`SELECT j.id jogo_id,j.data::text FROM fut_jogos j WHERE j.equipe_id=ANY($2::uuid[]) AND j.status='realizado' AND j.data BETWEEN $3::date AND $4::date AND EXISTS(SELECT 1 FROM fut_vinculos v WHERE v.atleta_id=$1 AND v.equipe_id=j.equipe_id AND v.inicio<=j.data AND (v.fim IS NULL OR v.fim>=j.data))`,[id,eqs,de,ate])),
  dm?safe(()=>query<{id:number;diagnostico:string|null;parte_corporal:string|null;status:string;conduta:string|null;data_entrada:string|null;previsao_retorno:string|null;estagio:string|null}>(`SELECT id,diagnostico,parte_corporal,status,conduta,data_entrada::text,previsao_retorno::text,estagio FROM dm_cases WHERE atleta_id=$1 ORDER BY criado_em DESC`,[id])):null,
  dm?safe(()=>query<{id:number;diagnostico:string|null;parte_corporal:string|null;data_entrada:string|null;data_alta:string|null;dias_fora:number|null;gravidade:string|null;conduta:string|null}>(`SELECT id,diagnostico,parte_corporal,data_entrada::text,data_alta::text,dias_fora,gravidade,conduta FROM dm_historico WHERE atleta_id=$1 AND temporada=$2 ORDER BY data_entrada DESC NULLS LAST,id DESC`,[id,String(ano)])):null,
  dm?safe(()=>query<{id:number;data:string|null;tipo_trabalho:string|null;local_queixa:string|null;hd:string|null;periodo:string|null;observacoes:string|null}>(`SELECT id,data::text,tipo_trabalho,local_queixa,hd,periodo,observacoes FROM dm_logs WHERE atleta_id=$1 AND data BETWEEN $2::date AND $3::date ORDER BY data DESC,id DESC`,[id,de,ate])):null,
  fis?safe(()=>query<{id:string;data:string;tipo:string;titulo:string;distancia:number;hsr:number;sprint:number;vel_max:number;duracao_min:number|null}>(`SELECT s.id,s.data::text,s.tipo,s.titulo,g.distancia::float,g.hsr::float,g.sprint::float,g.vel_max::float,g.duracao_min::float FROM fis_gps g JOIN fis_sessoes s ON s.id=g.sessao_id WHERE g.atleta_id=$1 AND s.equipe_id=ANY($2::uuid[]) AND g.bloco='' AND s.data BETWEEN $3::date AND $4::date ORDER BY s.data DESC,s.id`,[id,eqs,de,ate])):null,
  nut?safe(()=>query<{id:string;data:string;peso_kg:number|null;estatura_cm:number|null;gordura_pct:number|null;massa_magra_kg:number|null;massa_muscular_kg:number|null;metodo:string|null}>(`SELECT id,data::text,peso_kg::float,estatura_cm::float,gordura_pct::float,massa_magra_kg::float,massa_muscular_kg::float,metodo FROM nut_avaliacoes WHERE atleta_id=$1 AND data BETWEEN $2::date AND $3::date ORDER BY data DESC,id DESC`,[id,de,ate])):null,
  nut?safe(()=>query<{id:string;inicio:string;fim:string|null;objetivo:string;status:string}>(`SELECT id,inicio::text,fim::text,objetivo,status FROM nut_planos WHERE atleta_id=$1 AND inicio<=$3::date AND (fim IS NULL OR fim>=$2::date) ORDER BY inicio DESC`,[id,de,ate])):null,
  nut?safe(()=>query<{id:string;data:string;sessao:string;duracao_min:number;peso_pre_kg:number;peso_pos_kg:number;ingestao_ml:number;cor_urina:number|null}>(`SELECT id,data::text,sessao,duracao_min,peso_pre_kg::float,peso_pos_kg::float,ingestao_ml,cor_urina FROM nut_hidratacao WHERE atleta_id=$1 AND data BETWEEN $2::date AND $3::date ORDER BY data DESC,id DESC`,[id,de,ate])):null,
  nut?safe(()=>query<{id:string;numero:string;item:string;quantidade:number;unidade:string;status:string;data:string;posologia:string|null;custo:number|null}>(`SELECT d.id,d.numero,i.descricao item,d.quantidade::float,i.unidade,d.status,COALESCE(m.data_movimento,(d.criado_em AT TIME ZONE 'America/Sao_Paulo')::date)::text data,d.posologia,CASE WHEN d.status='entregue' AND m.custo_unitario IS NOT NULL AND NOT EXISTS(SELECT 1 FROM est_movimentos x WHERE x.estorno_de=m.id) THEN (d.quantidade*m.custo_unitario)::float END custo FROM nut_dispensacoes d JOIN est_itens i ON i.id=d.item_id LEFT JOIN est_movimentos m ON m.id=d.movimento_id WHERE d.atleta_id=$1 AND COALESCE(m.data_movimento,(d.criado_em AT TIME ZONE 'America/Sao_Paulo')::date) BETWEEN $2::date AND $3::date ORDER BY data DESC,d.id`,[id,de,ate])):null,
  custo?safe(()=>query<{id:string;data:string;tipo:string;porcoes:number;servidas:number;custos:(number|null)[]}>(`SELECT p.id,c.data::text,r.tipo,a.porcoes,p.porcoes_servidas servidas,COALESCE((SELECT array_agg(pi.custo::float) FROM nut_producao_itens pi WHERE pi.producao_id=p.id AND pi.consumo>0),'{}') custos FROM nut_producao_atletas a JOIN nut_producoes p ON p.id=a.producao_id JOIN nut_refeicoes r ON r.id=p.refeicao_id JOIN nut_cardapios c ON c.id=r.cardapio_id WHERE a.atleta_id=$1 AND a.porcoes>0 AND p.estornada_em IS NULL AND c.status='publicado' AND c.data BETWEEN $2::date AND $3::date ORDER BY c.data DESC,r.tipo`,[id,de,ate])):null,
  podeRH(u.perfil)?safe(()=>alojamentoAtleta(u,id)):null,
  permite(u.perfil,"sau.saude","disponibilidade")&&atleta.atual?safe(()=>disponibilidade(u,{equipe:atleta.atual!.equipe_id}).then(xs=>xs.find(x=>x.atleta_id===id)??null)):null,
  permite(u.perfil,"est.estoque","ver")?safe(()=>query<{id:string;numero:string;data:string;item:string;quantidade:number;unidade:string;uso:string;devolvida:number}>(`SELECT i.id,e.numero,e.data_entrega::text data,k.descricao item,i.quantidade::float,k.unidade,i.uso,COALESCE((SELECT SUM(d.quantidade) FROM est_kit_devolucoes d WHERE d.entrega_item_id=i.id),0)::float devolvida FROM est_kit_entregas e JOIN est_kit_entrega_itens i ON i.entrega_id=e.id JOIN est_itens k ON k.id=i.item_id JOIN est_locais l ON l.id=e.local_id WHERE e.atleta_id=$1 AND e.data_entrega BETWEEN $2::date AND $3::date AND l.entidade_id=ANY($4::uuid[]) ORDER BY e.data_entrega DESC,e.numero`,[id,de,ate,ents])):null
 ]);
 const stats=indicadoresAtleta(folhas??[],jogos??[],esperados??[],mes);
 const refeicoesComCusto=refeicoes?.map(x=>{const porcao=custoPorRefeicao(x.custos,x.servidas);return {...x,porcao,atribuido:porcao===null?null:centavos(x.porcoes*x.custos.reduce<number>((n,v)=>n+(v??0),0)/x.servidas)}})??null;
 const rm=refeicoesComCusto?.filter(x=>x.data.startsWith(mes))??[],sm=sup?.filter(x=>x.status==="entregue"&&x.data.startsWith(mes))??[];
 const custoRefeicoes=somaConhecida(rm.map(x=>x.atribuido)),custoSuplementos=somaConhecida(sm.map(x=>x.custo));
 return {atleta,ano,atual,de,ate,mes,meses,temporadas:ts,permissoes:{custo,dm,nut,fis,alojamento:podeRH(u.perfil),kits:permite(u.perfil,"est.estoque","ver")},folhas,jogos,esperados,stats,saude,hist,logs,gps,avaliacoes,planos,hidratacao,sup,refeicoes:refeicoesComCusto,custoRefeicoes,custoSuplementos,alojamento,disp,kits};
}
export type Ficha360=NonNullable<Awaited<ReturnType<typeof ficha360>>>;
