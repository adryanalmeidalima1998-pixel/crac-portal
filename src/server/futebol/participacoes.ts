import "server-only";
import {z} from "zod";
import {query,transaction} from "../db";
import {minhasEquipes} from "./elenco";
import {permite} from "@/lib/permissoes";
import {Participacao,Porcao,type Participacao as LinhaJogo,type Porcao as LinhaRefeicao} from "@/lib/futebol/ficha-360";
import type {Usuario} from "../auth";
import {idsEntidades} from "../entidades";
const uuid=z.string().uuid();
export class ErroRegistroAtleta extends Error{}
export async function participantesJogo(u:Usuario,jogoId:string){
 if(!uuid.safeParse(jogoId).success||!permite(u.perfil,"fut.futebol","ver"))return null;
 const eqs=(await minhasEquipes(u)).map(e=>e.id);
 const [j]=await query<{id:string;equipe_id:string;data:string;status:string}>(`SELECT id,equipe_id,data::text,status FROM fut_jogos WHERE id=$1 AND equipe_id=ANY($2::uuid[])`,[jogoId,eqs]);if(!j)return null;
 const atletas=await query<{id:number;nome:string;posicao:string|null;situacao:LinhaJogo["situacao"]|null;minutos:number|null;gols:number|null;assistencias:number|null}>(`SELECT DISTINCT s.id,s.nome,s.posicao,a.situacao,a.minutos,a.gols,a.assistencias FROM squad s JOIN fut_vinculos v ON v.atleta_id=s.id LEFT JOIN fut_jogo_atletas a ON a.jogo_id=$1 AND a.atleta_id=s.id WHERE v.equipe_id=$2 AND v.inicio<=$3::date AND (v.fim IS NULL OR v.fim>=$3::date) ORDER BY s.nome`,[jogoId,j.equipe_id,j.data]);
 return {j,atletas,podeEditar:j.status==="realizado"&&permite(u.perfil,"fut.futebol","programar")};
}
export async function salvarParticipantes(u:Usuario,jogoId:string,linhas:LinhaJogo[]){
 if(!permite(u.perfil,"fut.futebol","programar")||!uuid.safeParse(jogoId).success)throw new ErroRegistroAtleta("Sem permissão.");
 const p=z.array(Participacao).min(1).max(100).safeParse(linhas);
 if(!p.success||new Set(linhas.map(x=>x.atleta_id)).size!==linhas.length)throw new ErroRegistroAtleta(p.success?"Atletas duplicados.":p.error.issues[0].message);
 const eqs=(await minhasEquipes(u)).map(e=>e.id);
 await transaction(async c=>{
  const j=(await c.query<{equipe_id:string;data:string;status:string}>(`SELECT equipe_id,data::text,status FROM fut_jogos WHERE id=$1 AND equipe_id=ANY($2::uuid[]) FOR UPDATE`,[jogoId,eqs])).rows[0];
  if(!j||j.status!=="realizado")throw new ErroRegistroAtleta("Somente partidas realizadas de sua equipe podem receber minutagem.");
  const ids=linhas.map(x=>x.atleta_id);
  const r=await c.query<{id:number}>(`SELECT DISTINCT atleta_id AS id FROM fut_vinculos WHERE equipe_id=$1 AND atleta_id=ANY($2::int[]) AND inicio<=$3::date AND (fim IS NULL OR fim>=$3::date)`,[j.equipe_id,ids,j.data]);
  if(r.rows.length!==ids.length)throw new ErroRegistroAtleta("Há atleta que não pertencia à equipe na data do jogo.");
  for(const x of p.data){
   await c.query(`INSERT INTO fut_jogo_atletas(jogo_id,atleta_id,situacao,minutos,gols,assistencias,atualizado_por) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(jogo_id,atleta_id) DO UPDATE SET situacao=excluded.situacao,minutos=excluded.minutos,gols=excluded.gols,assistencias=excluded.assistencias,atualizado_por=excluded.atualizado_por,atualizado_em=now()`,[jogoId,x.atleta_id,x.situacao,x.minutos,x.gols,x.assistencias,u.id]);
  }
  await c.query("INSERT INTO auditoria(usuario_id,acao,alvo,detalhes) VALUES($1,'futebol.participacao.registrar',$2,$3)",[u.id,jogoId,JSON.stringify({atletas:ids})]);
 });
}
/** Cozinha só recebe identidade e porções, sem prontuário, avaliações ou valores de folha. */
export async function atletasRefeicoesDia(u:Usuario,dia:string){
 if(!permite(u.perfil,"nut.nutricao","producao"))return [];
 const ents=await idsEntidades(u);
 return query<{id:number;nome:string;registros:{producao_id:string;porcoes:number}[]}>(`SELECT s.id,s.nome,COALESCE((SELECT json_agg(json_build_object('producao_id',a.producao_id,'porcoes',a.porcoes)) FROM nut_producao_atletas a JOIN nut_producoes p ON p.id=a.producao_id JOIN nut_refeicoes r ON r.id=p.refeicao_id JOIN nut_cardapios c ON c.id=r.cardapio_id WHERE a.atleta_id=s.id AND p.estornada_em IS NULL AND c.data=$1::date),'[]') registros FROM squad s WHERE EXISTS(SELECT 1 FROM fut_vinculos v JOIN fut_equipes e ON e.id=v.equipe_id WHERE v.atleta_id=s.id AND e.entidade_id=ANY($2::uuid[]) AND e.tipo='profissional' AND v.inicio<=$1::date AND (v.fim IS NULL OR v.fim>=$1::date)) ORDER BY s.nome`,[dia,ents]);
}
export async function salvarPorcoes(u:Usuario,producaoId:string,linhas:LinhaRefeicao[]){
 if(!permite(u.perfil,"nut.nutricao","producao")||!uuid.safeParse(producaoId).success)throw new ErroRegistroAtleta("Sem permissão.");
 const p=z.array(Porcao).min(1).max(100).safeParse(linhas);
 if(!p.success||new Set(linhas.map(x=>x.atleta_id)).size!==linhas.length)throw new ErroRegistroAtleta("Porções inválidas ou atletas duplicados.");
 const ents=await idsEntidades(u);
 await transaction(async c=>{
  const d=(await c.query<{data:string;publico:string;porcoes_servidas:number}>(`SELECT c.data::text,c.publico,p.porcoes_servidas FROM nut_producoes p JOIN nut_refeicoes r ON r.id=p.refeicao_id JOIN nut_cardapios c ON c.id=r.cardapio_id WHERE p.id=$1 AND p.estornada_em IS NULL AND c.status='publicado' FOR UPDATE OF p`,[producaoId])).rows[0];
  if(!d||!["profissional","geral"].includes(d.publico))throw new ErroRegistroAtleta("Produção não disponível para registro do profissional.");
  const ids=linhas.map(x=>x.atleta_id);
  const r=await c.query<{id:number}>(`SELECT DISTINCT v.atleta_id id FROM fut_vinculos v JOIN fut_equipes e ON e.id=v.equipe_id WHERE e.tipo='profissional' AND e.entidade_id=ANY($1::uuid[]) AND v.atleta_id=ANY($2::int[]) AND v.inicio<=$3::date AND (v.fim IS NULL OR v.fim>=$3::date)`,[ents,ids,d.data]);
  if(r.rows.length!==ids.length)throw new ErroRegistroAtleta("Há atleta fora do elenco nesta data.");
  const atual=(await c.query<{total:number}>(`SELECT COALESCE(SUM(porcoes),0)::int total FROM nut_producao_atletas WHERE producao_id=$1 AND NOT(atleta_id=ANY($2::int[]))`,[producaoId,ids])).rows[0].total;
  if(atual+linhas.reduce((n,x)=>n+x.porcoes,0)>d.porcoes_servidas)throw new ErroRegistroAtleta("As porções individuais excedem as porções servidas na produção.");
  for(const x of p.data)await c.query(`INSERT INTO nut_producao_atletas(producao_id,atleta_id,porcoes,atualizado_por) VALUES($1,$2,$3,$4) ON CONFLICT(producao_id,atleta_id) DO UPDATE SET porcoes=excluded.porcoes,atualizado_por=excluded.atualizado_por,atualizado_em=now()`,[producaoId,x.atleta_id,x.porcoes,u.id]);
  await c.query("INSERT INTO auditoria(usuario_id,acao,alvo,detalhes) VALUES($1,'nutricao.porcoes.registrar',$2,$3)",[u.id,producaoId,JSON.stringify({atletas:ids})]);
 });
}
