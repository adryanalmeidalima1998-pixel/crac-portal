import "server-only";
import { one, query, transaction } from "../db";
import type { Usuario } from "../auth";
import { idsEntidades } from "../entidades";
import { minhasEquipes, ErroFutebol, podeFut } from "./elenco";
import { addDias } from "@/lib/futebol/microciclo";
import { EntradaProgramacao, organizarSemana, periodoDoHorario, type ItemProgramacao } from "@/lib/futebol/programacao-semanal";

export async function profissionalCompartilhado(){
 return one<{id:string;nome:string;entidade_id:string}>("SELECT id,nome,entidade_id FROM fut_equipes WHERE codigo='PRO' AND tipo='profissional' AND ativa");
}
export async function acessoProgramacao(u:Usuario,equipe:{id:string;entidade_id:string}){
 if(u.trocar_senha||!podeFut(u,"programar"))return {editar:false,calendario:false};
 const equipes=await minhasEquipes(u),calendario=equipes.some(e=>e.id===equipe.id);
 // A comissão sem vínculo de equipe pode montar a rotina compartilhada do próprio CNPJ.
 // Não amplia a autorização das sessões, jogos, elenco ou DM; comissão só da base não edita o profissional.
 const editar=calendario||(u.perfil==="comissao"&&equipes.length===0&&(await idsEntidades(u)).includes(equipe.entidade_id));
 return {editar,calendario};
}
export async function podeEditarProgramacao(u:Usuario,equipe:{id:string;entidade_id:string}){
 return (await acessoProgramacao(u,equipe)).editar;
}
/** Única projeção compartilhada entre áreas: apenas dados operacionais do Profissional.
 * Nunca lê objetivos dos treinos, exercícios, informações clínicas, atletas ou dados de outras equipes. */
export async function programacaoSemanal(u:Usuario,inicio:string){
 if(u.trocar_senha)throw new ErroFutebol("Atualize sua senha.");
 const equipe=await profissionalCompartilhado();if(!equipe||u.perfil==="fisioterapia")return null;
 const p=[equipe.id,inicio,addDias(inicio,6)];
 const [manuais,treinos,jogos,acesso]=await Promise.all([
 query<Omit<ItemProgramacao,"origem"|"status">>(`SELECT id,data::text data,periodo,to_char(horario,'HH24:MI') horario,horario_texto,tipo,titulo,local,observacao,versao
 FROM fut_programacao_itens WHERE equipe_id=$1 AND data BETWEEN $2 AND $3 AND cancelado_em IS NULL ORDER BY criado_em,id`,p),
 query<{id:string;data:string;horario:string|null;tipo:string;local:string|null;valencia:string|null;status:string}>(`SELECT id,data::text data,to_char(horario,'HH24:MI') horario,tipo,local,valencia,status
 FROM fut_sessoes WHERE equipe_id=$1 AND data BETWEEN $2 AND $3 AND status<>'cancelada' ORDER BY data,horario,id`,p),
 query<{id:string;data:string;horario:string|null;adversario:string;local:string|null;mando:string;status:string}>(`SELECT id,data::text data,to_char(horario,'HH24:MI') horario,adversario,local,mando,status
 FROM fut_jogos WHERE equipe_id=$1 AND data BETWEEN $2 AND $3 AND status NOT IN ('cancelado','adiado') ORDER BY data,horario,id`,p),
 acessoProgramacao(u,equipe)
 ]);
 const itens:ItemProgramacao[]=[...manuais.map(i=>({...i,origem:"manual" as const,status:null})),...treinos.map(i=>({id:i.id,data:i.data,horario:i.horario,horario_texto:null,periodo:periodoDoHorario(i.horario),tipo:i.valencia==="recuperacao"?"recuperacao" as const:i.valencia==="folga"?"folga" as const:"treino" as const,titulo:i.valencia==="recuperacao"?"Recovery":i.valencia==="folga"?"Folga":i.tipo==="goleiros"?"Treino de goleiros":"Treino de campo",local:i.local,observacao:null,origem:"sessao" as const,versao:0,status:i.status})),...jogos.map(i=>({id:i.id,data:i.data,horario:i.horario,horario_texto:null,periodo:periodoDoHorario(i.horario),tipo:"jogo" as const,titulo:i.mando==="fora"?i.adversario+" x CRAC":"CRAC x "+i.adversario,local:i.local,observacao:null,origem:"jogo" as const,versao:0,status:i.status}))];
 return {equipe:{id:equipe.id,nome:equipe.nome},...acesso,dias:organizarSemana(inicio,itens)};
}
export async function salvarProgramacao(u:Usuario,d:EntradaProgramacao){
 const equipe=await profissionalCompartilhado();
 if(!equipe||!await podeEditarProgramacao(u,equipe))throw new ErroFutebol("Seu perfil tem acesso somente para consulta.");
 return transaction(async c=>{
  if(d.id){
   const a=await c.query("UPDATE fut_programacao_itens SET data=$1,periodo=$2,horario=$3,horario_texto=$4,tipo=$5,titulo=$6,local=$7,observacao=$8,versao=versao+1,atualizado_em=now() WHERE id=$9 AND equipe_id=$10 AND versao=$11 AND cancelado_em IS NULL RETURNING id",[d.datas[0],d.periodo,d.horario,d.horario_texto,d.tipo,d.titulo,d.local,d.observacao,d.id,equipe.id,d.versao]);
   if(!a.rowCount)throw new ErroFutebol("Atividade alterada por outro usuário. Atualize a página.");
   await c.query("INSERT INTO auditoria(usuario_id,acao,alvo,detalhes) VALUES($1,'futebol.programacao.editar',$2,$3)",[u.id,d.id,JSON.stringify({data:d.datas[0],versao:d.versao+1})]);
  }else for(const data of d.datas){
   const a=await c.query<{id:string}>(`INSERT INTO fut_programacao_itens(equipe_id,data,periodo,horario,horario_texto,tipo,titulo,local,observacao,chave_envio,criado_por)
   VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) ON CONFLICT(chave_envio,data) DO NOTHING RETURNING id`,[equipe.id,data,d.periodo,d.horario,d.horario_texto,d.tipo,d.titulo,d.local,d.observacao,d.chave_envio,u.id]);
   if(a.rowCount)await c.query("INSERT INTO auditoria(usuario_id,acao,alvo,detalhes) VALUES($1,'futebol.programacao.criar',$2,$3)",[u.id,a.rows[0].id,JSON.stringify({data})]);
  }
 });
}
export async function cancelarProgramacao(u:Usuario,id:string,versao:number){
 const equipe=await profissionalCompartilhado();if(!equipe||!await podeEditarProgramacao(u,equipe))throw new ErroFutebol("Seu perfil tem acesso somente para consulta.");
 return transaction(async c=>{
  const a=await c.query("UPDATE fut_programacao_itens SET cancelado_em=now(),versao=versao+1,atualizado_em=now() WHERE id=$1 AND equipe_id=$2 AND versao=$3 AND cancelado_em IS NULL RETURNING id",[id,equipe.id,versao]);
  if(!a.rowCount)throw new ErroFutebol("Atividade alterada por outro usuário. Atualize a página.");
  await c.query("INSERT INTO auditoria(usuario_id,acao,alvo,detalhes) VALUES($1,'futebol.programacao.cancelar',$2,$3)",[u.id,id,JSON.stringify({versao:versao+1})]);
 });
}
