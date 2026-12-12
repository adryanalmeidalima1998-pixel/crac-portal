import "server-only";
import { z } from "zod";
import { query,one,transaction } from "../db";
import { registrar,type Usuario } from "../auth";
import { MODELO_PADRAO,MODELOS } from "@/lib/assistente/modelos";
import { idValido } from "@/lib/assistente/catalogo";
import type { RespostaInteligencia } from "../inteligencia";
import { normalizar } from "@/lib/assistente/modelo";
export async function modeloAtivo(){
 const r=await one<{versao:string}>("SELECT versao FROM ia_config WHERE chave='modelo'");
 return MODELOS.find(m=>m.versao===r?.versao)??MODELO_PADRAO;
}
export async function reservarChamada(u:Usuario){
 const r=await one<{chamadas:number}>(`INSERT INTO ia_limites(usuario_id,janela,chamadas) VALUES($1,date_trunc('minute',now()),1) ON CONFLICT(usuario_id) DO UPDATE SET chamadas=CASE WHEN ia_limites.janela<date_trunc('minute',now()) THEN 1 ELSE ia_limites.chamadas+1 END,janela=date_trunc('minute',now()) WHERE ia_limites.janela<date_trunc('minute',now()) OR ia_limites.chamadas<20 RETURNING chamadas`,[u.id]);return !!r;
}
export async function registrarEvento(u:Usuario,modelo:string,resultado:RespostaInteligencia,ms:number){
 // Sem pergunta, parâmetros, respostas, valores ou registros do clube. O ID do usuário só vincula o feedback à sessão e não é exibido no painel.
 const e=await one<{id:string}>(`INSERT INTO ia_eventos(usuario_id,perfil,modelo,intencao,resultado,duracao_ms) VALUES($1,$2,$3,$4,$5,$6) RETURNING id`,[u.id,u.perfil,modelo,resultado.intencao??null,resultado.resultado??"erro",Math.round(ms)]);
 return e?.id;
}
const admin=(u:Usuario)=>{if(u.perfil!=="admin"||u.trocar_senha)throw Error("Sem permissão.");};
export async function dadosAprendizado(u:Usuario){
 admin(u);const [modelo,eventos,metricas,top,exemplos,publicacoes]=await Promise.all([modeloAtivo(),
 query<{id:string;perfil:string;modelo:string;intencao:string|null;resultado:string;duracao_ms:number;data:string;feedback:string|null;avaliacao:string|null;intencao_corrigida:string|null}>(`SELECT id,perfil,modelo,intencao,resultado,duracao_ms,to_char(criado_em AT TIME ZONE 'America/Sao_Paulo','DD/MM/YYYY HH24:MI') data,feedback,avaliacao,intencao_corrigida FROM ia_eventos WHERE criado_em>=now()-interval '30 days' ORDER BY criado_em DESC LIMIT 100`),
 one<{total:number;reconhecidos:number;nao_reconhecidos:number;ambiguos:number;bloqueados:number;erros:number;avaliados:number;corretos:number;media:number|null}>(`SELECT count(*)::int total,count(*) FILTER(WHERE resultado='reconhecido')::int reconhecidos,count(*) FILTER(WHERE resultado='desconhecido')::int nao_reconhecidos,count(*) FILTER(WHERE resultado='ambiguo')::int ambiguos,count(*) FILTER(WHERE resultado='bloqueado')::int bloqueados,count(*) FILTER(WHERE resultado='erro')::int erros,count(avaliacao)::int avaliados,count(*) FILTER(WHERE avaliacao='correta')::int corretos,avg(duracao_ms)::float media FROM ia_eventos WHERE criado_em>=now()-interval '30 days'`),
 query<{intencao:string;n:number}>("SELECT intencao,count(*)::int n FROM ia_eventos WHERE criado_em>=now()-interval '30 days' AND intencao IS NOT NULL GROUP BY intencao ORDER BY n DESC LIMIT 20"),
 query<{id:string;texto:string;intencao:string;estado:string}>(`SELECT id,texto,intencao,estado FROM ia_exemplos ORDER BY criado_em DESC LIMIT 200`),
 query<{versao:string;anterior:string|null;data:string}>("SELECT versao,anterior,to_char(criado_em AT TIME ZONE 'America/Sao_Paulo','DD/MM/YYYY HH24:MI') data FROM ia_publicacoes ORDER BY criado_em DESC LIMIT 30")]);return {modelo,eventos,metricas,top,exemplos,publicacoes};
}
const uuid=z.string().uuid();
export function exemploSeguro(texto:string){
 // Retém apenas frases sintéticas curtas, revisão humana obrigatória. Sem números pessoais, URLs, e-mails ou CPF.
 return texto.trim().length>=3&&texto.length<=180&&!/[@]|https?:|www\.|\d{5,}|\b\d{3}[.\s]\d{3}/i.test(texto)&&!/(senha|cpf|cnpj|diagnostico|prontuario|telefone|salario de)/.test(normalizar(texto));
}
export async function revisarEvento(u:Usuario,id:string,avaliacao:string,correcao:string){
 admin(u);if(!uuid.safeParse(id).success||!["correta","incorreta"].includes(avaliacao)||(avaliacao==="incorreta"&&!idValido(correcao)))throw Error("Revise a classificação.");
 const row=await one("UPDATE ia_eventos SET avaliacao=$2,intencao_corrigida=$3,revisado_por=$4,revisado_em=now() WHERE id=$1 RETURNING id",[id,avaliacao,avaliacao==="incorreta"?correcao:null,u.id]);if(!row)throw Error("Evento não encontrado.");await registrar(u.id,"ia.revisar",id,{avaliacao});
}
export async function proporExemplo(u:Usuario,texto:string,intencao:string,confirmado:boolean){
 admin(u);if(!confirmado||!exemploSeguro(texto)||!idValido(intencao))throw Error("Informe uma frase sintética sem dados pessoais e a intenção correta.");
 await query("INSERT INTO ia_exemplos(texto,intencao,criado_por) VALUES($1,$2,$3)",[texto.trim(),intencao,u.id]);await registrar(u.id,"ia.exemplo.propor",null,{intencao});
}
export async function revisarExemplo(u:Usuario,id:string,estado:string){
 admin(u);if(!uuid.safeParse(id).success||!["aprovado","rejeitado"].includes(estado))throw Error("Revisão inválida.");
 const r=await one("UPDATE ia_exemplos SET estado=$2,revisado_por=$3,revisado_em=now() WHERE id=$1 AND estado='pendente' RETURNING id",[id,estado,u.id]);if(!r)throw Error("Exemplo não encontrado ou já revisado.");await registrar(u.id,"ia.exemplo.revisar",id,{estado});
}
export async function exemplosAprovados(u:Usuario){admin(u);return query<{texto:string;intencao:string}>("SELECT texto,intencao FROM ia_exemplos WHERE estado='aprovado' ORDER BY criado_em,id");}
export async function publicarModelo(u:Usuario,versao:string,confirmado:boolean){
 admin(u);if(!confirmado||!MODELOS.some(m=>m.versao===versao))throw Error("Confirme uma versão treinada disponível neste deploy.");
 await transaction(async c=>{
  await c.query("SELECT pg_advisory_xact_lock(202712034)");
  const r=await c.query<{versao:string}>("SELECT versao FROM ia_config WHERE chave='modelo'");const anterior=r.rows[0]?.versao??MODELO_PADRAO.versao;
  if(anterior===versao)return;
  await c.query("INSERT INTO ia_config(chave,versao,atualizado_por) VALUES('modelo',$1,$2) ON CONFLICT(chave) DO UPDATE SET versao=excluded.versao,atualizado_por=excluded.atualizado_por,atualizado_em=now()",[versao,u.id]);
  await c.query("INSERT INTO ia_publicacoes(versao,anterior,usuario_id) VALUES($1,$2,$3)",[versao,anterior,u.id]);
  await c.query("INSERT INTO auditoria(usuario_id,acao,alvo,detalhes) VALUES($1,'ia.modelo.publicar',$2,$3)",[u.id,versao,JSON.stringify({anterior})]);
 });
}

export async function avaliarEvento(u:Usuario,id:string,feedback:string){if(!uuid.safeParse(id).success||!["util","nao_util"].includes(feedback))return false;return !!await one("UPDATE ia_eventos SET feedback=$3 WHERE id=$1 AND usuario_id=$2 RETURNING id",[id,u.id,feedback]);}
