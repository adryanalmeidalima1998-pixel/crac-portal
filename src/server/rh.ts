import "server-only";
import { z } from "zod";
import type { Usuario } from "./auth";
import { query,one,transaction } from "./db";
import type { PoolClient } from "pg";
import { idsEntidades,entidadesDoUsuario } from "./entidades";
import { podeRH,podeOcupacaoAgregada,picoOcupacao,sobrepoe,dataValida } from "@/lib/rh";
import { hojeBR } from "@/lib/periodo";
export class ErroRH extends Error {}
const exigir=(u:Usuario)=>{if(!podeRH(u.perfil))throw new ErroRH("Acesso restrito ao RH e à Presidência.");};
const uuid=z.string().uuid(), opcUuid=z.union([uuid,z.literal("")]).transform(v=>v||null);
const data=z.string().refine(dataValida,"Data inválida."), opcData=z.union([data,z.literal("")]).transform(v=>v||null);
const texto=(n:number)=>z.string().trim().max(n), opc=(n:number)=>texto(n).transform(v=>v||null);
const auditar=(c:PoolClient,u:Usuario,acao:string,alvo:string,detalhes:object={})=>c.query("INSERT INTO auditoria(usuario_id,acao,alvo,detalhes) VALUES($1,$2,$3,$4)",[u.id,"rh."+acao,alvo,JSON.stringify(detalhes)]);
async function colaborador(c:PoolClient,u:Usuario,id:string){
 const ents=await idsEntidades(u);
 const r=(await c.query<{id:string;entidade_id:string;parceiro_id:string}>("SELECT id,entidade_id,parceiro_id FROM rh_colaboradores WHERE id=$1 AND entidade_id=ANY($2::uuid[]) FOR UPDATE",[id,ents])).rows[0];
 if(!r)throw new ErroRH("Colaborador não encontrado nesta entidade.");return r;
}
export const ColaboradorForm=z.object({entidade:uuid,parceiro:opcUuid,nome:texto(160),cpf:texto(20),matricula:opc(40)});
export async function cadastrarColaborador(u:Usuario,d:z.infer<typeof ColaboradorForm>){
 exigir(u);if(!(await idsEntidades(u)).includes(d.entidade))throw new ErroRH("Entidade fora do seu acesso.");
 return transaction(async c=>{
  let parceiro=d.parceiro;
  if(!parceiro){
   const cpf=d.cpf.replace(/\D/g,"");if(cpf.length!==11||d.nome.length<2)throw new ErroRH("Para uma pessoa nova, informe nome completo e CPF (11 dígitos). Se já cadastrada, selecione o parceiro.");
   const existente=(await c.query<{id:string;tipo_pessoa:string}>("SELECT id,tipo_pessoa FROM parceiros WHERE documento=$1",[cpf])).rows[0];
   if(existente)throw new ErroRH("Já existe uma pessoa com este CPF. Localize-a no cadastro de parceiros.");
   parceiro=(await c.query<{id:string}>("INSERT INTO parceiros(tipo_pessoa,nome,documento,papeis,criado_por) VALUES('PF',$1,$2,ARRAY['funcionario'],$3) RETURNING id",[d.nome,cpf,u.id])).rows[0].id;
  }
  const p=(await c.query("SELECT id FROM parceiros WHERE id=$1 AND tipo_pessoa='PF' AND ativo FOR UPDATE",[parceiro])).rows[0];if(!p)throw new ErroRH("Escolha uma pessoa física ativa.");
  const r=(await c.query<{id:string}>("INSERT INTO rh_colaboradores(entidade_id,parceiro_id,matricula,criado_por) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING id",[d.entidade,parceiro,d.matricula,u.id])).rows[0];
  if(!r)throw new ErroRH("Pessoa ou matrícula já cadastrada nesta entidade.");
  await c.query("UPDATE parceiros SET papeis=array_append(papeis,'funcionario'),atualizado_em=now() WHERE id=$1 AND NOT ('funcionario'=ANY(papeis))",[parceiro]);
  await auditar(c,u,"colaborador",r.id,{entidade:d.entidade});return r.id;
 });
}
export const VinculoForm=z.object({colaborador:uuid,tipo:z.enum(["clt","pj","estagio","autonomo","outro"]),funcao:texto(120).refine(s=>s.length>=2),centro:uuid,inicio:data,fim:opcData,contrato:opcUuid,observacao:opc(1000)});
export async function criarVinculo(u:Usuario,d:z.infer<typeof VinculoForm>){
 exigir(u);if(d.fim&&d.fim<=d.inicio)throw new ErroRH("Fim deve ser posterior ao início.");
 return transaction(async c=>{
  const col=await colaborador(c,u,d.colaborador);
  if(!(await c.query("SELECT id FROM centros_custo WHERE id=$1 AND ativo AND (entidade_id IS NULL OR entidade_id=$2)",[d.centro,col.entidade_id])).rowCount)throw new ErroRH("Centro de custo inválido.");
  if(d.contrato&&!(await c.query("SELECT k.id FROM jur_contratos k JOIN jur_partes p ON p.contrato_id=k.id WHERE k.id=$1 AND k.entidade_id=$2 AND p.parceiro_id=$3",[d.contrato,col.entidade_id,col.parceiro_id])).rowCount)throw new ErroRH("Contrato não pertence à pessoa e entidade.");
  if((await c.query("SELECT 1 FROM rh_vinculos WHERE colaborador_id=$1 AND inicio<COALESCE($3::date,'infinity'::date) AND COALESCE(fim,'infinity'::date)>$2::date",[col.id,d.inicio,d.fim])).rowCount)throw new ErroRH("Já existe vínculo no período. Encerre o vínculo anterior antes de relotar.");
  const id=(await c.query<{id:string}>("INSERT INTO rh_vinculos(colaborador_id,tipo,funcao,centro_custo_id,inicio,fim,contrato_id,observacao,criado_por) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id",[col.id,d.tipo,d.funcao,d.centro,d.inicio,d.fim,d.contrato,d.observacao,u.id])).rows[0].id;
  await auditar(c,u,"vinculo",col.id,{id});return id;
 });
}
export async function encerrarVinculo(u:Usuario,id:string,fim:string){
 exigir(u);uuid.parse(id);data.parse(fim);return transaction(async c=>{
  const r=(await c.query<{colaborador_id:string;inicio:string;fim:string|null}>("SELECT colaborador_id,inicio::text,fim::text FROM rh_vinculos WHERE id=$1",[id])).rows[0];if(!r)throw new ErroRH("Vínculo não encontrado.");
  await colaborador(c,u,r.colaborador_id);
  const v=(await c.query("UPDATE rh_vinculos SET fim=$2 WHERE id=$1 AND inicio<$2::date AND (fim IS NULL OR fim>$2::date) RETURNING id",[id,fim])).rowCount;if(!v)throw new ErroRH("Data de encerramento inválida ou vínculo já encerrado.");
  await auditar(c,u,"encerrar_vinculo",r.colaborador_id,{id,fim});
 });
}
export async function arquivoSeguro(f:unknown){
 if(!(f instanceof File)||!f.size)return null;
 if(f.size>4*1024*1024)throw new ErroRH("Arquivo deve ter até 4 MB.");
 const b=Buffer.from(await f.arrayBuffer());const tipo=b.subarray(0,5).toString()==="%PDF-"?"application/pdf":b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))?"image/png":b[0]===255&&b[1]===216&&b[2]===255?"image/jpeg":null;
 if(!tipo)throw new ErroRH("Envie PDF, PNG ou JPEG.");
 return {nome:f.name.replace(/[^\p{L}\p{N} ._-]/gu,"_").slice(0,120),mime:tipo,bytes:b};
}
export const DocumentoForm=z.object({colaborador:uuid,tipo:texto(100).refine(s=>s.length>=2),emissao:opcData,vencimento:opcData,substitui:opcUuid});
export async function registrarDocumento(u:Usuario,d:z.infer<typeof DocumentoForm>,f:unknown){
 exigir(u);const a=await arquivoSeguro(f);if(d.emissao&&d.vencimento&&d.vencimento<d.emissao)throw new ErroRH("Vencimento anterior à emissão.");
 return transaction(async c=>{
  await colaborador(c,u,d.colaborador);
  const id=(await c.query<{id:string}>("INSERT INTO rh_documentos(colaborador_id,tipo,emissao,vencimento,arquivo_nome,arquivo_mime,arquivo,criado_por) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id",[d.colaborador,d.tipo,d.emissao,d.vencimento,a?.nome??null,a?.mime??null,a?.bytes??null,u.id])).rows[0].id;
  if(d.substitui&&!(await c.query("UPDATE rh_documentos SET substituido_por=$3 WHERE id=$1 AND colaborador_id=$2 AND substituido_por IS NULL",[d.substitui,d.colaborador,id])).rowCount)throw new ErroRH("Documento anterior inválido.");
  await auditar(c,u,"documento",d.colaborador,{id});
 });
}
export const EscalaForm=z.object({colaborador:uuid,local:uuid,inicio:z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/),fim:z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/),observacao:opc(500)});
export async function criarEscala(u:Usuario,d:z.infer<typeof EscalaForm>){
 exigir(u);if(d.fim<=d.inicio||!dataValida(d.inicio.slice(0,10))||!dataValida(d.fim.slice(0,10)))throw new ErroRH("Período inválido.");
 return transaction(async c=>{
  const col=await colaborador(c,u,d.colaborador);
  if(!(await c.query("SELECT 1 FROM pat_imoveis WHERE id=$1 AND entidade_id=$2 AND situacao IN ('em_uso','disponivel')",[d.local,col.entidade_id])).rowCount)throw new ErroRH("Local inválido.");
  if(!(await c.query("SELECT 1 FROM rh_vinculos WHERE colaborador_id=$1 AND inicio<=$2::timestamp::date AND COALESCE(fim,'infinity'::date)>($3::timestamp-interval '1 minute')::date",[col.id,d.inicio,d.fim])).rowCount)throw new ErroRH("Escala precisa estar dentro de um vínculo ativo.");
  if((await c.query("SELECT 1 FROM rh_escalas WHERE colaborador_id=$1 AND situacao<>'cancelada' AND inicio<$3::timestamp AND fim>$2::timestamp",[col.id,d.inicio,d.fim])).rowCount)throw new ErroRH("Já existe escala nesse horário.");
  const id=(await c.query<{id:string}>("INSERT INTO rh_escalas(colaborador_id,local_id,inicio,fim,observacao,criado_por) VALUES($1,$2,$3,$4,$5,$6) RETURNING id",[col.id,d.local,d.inicio,d.fim,d.observacao,u.id])).rows[0].id;
  await auditar(c,u,"escala",col.id,{id});return id;
 });
}
export async function situacaoEscala(u:Usuario,id:string,situacao:string){
 exigir(u);uuid.parse(id);z.enum(["realizada","cancelada"]).parse(situacao);
 const ents=await idsEntidades(u);await transaction(async c=>{const r=(await c.query<{colaborador_id:string}>("UPDATE rh_escalas s SET situacao=$3 FROM rh_colaboradores r WHERE s.id=$1 AND s.colaborador_id=r.id AND r.entidade_id=ANY($2::uuid[]) AND s.situacao='planejada' RETURNING s.colaborador_id",[id,ents,situacao])).rows[0];if(!r)throw new ErroRH("Escala indisponível.");await auditar(c,u,"escala_status",r.colaborador_id,{id,situacao});});
}
export async function resumoRH(u:Usuario,ref=hojeBR().iso){
 exigir(u);const ents=await idsEntidades(u);
 return (await one<{colaboradores:number;ativos:number;docs_vencidos:number;docs_vencendo:number;escalas:number}>(`SELECT COUNT(*)::int colaboradores,COUNT(*) FILTER(WHERE EXISTS(SELECT 1 FROM rh_vinculos v WHERE v.colaborador_id=c.id AND v.inicio<=$2::date AND (v.fim IS NULL OR v.fim>$2::date)))::int ativos,
 (SELECT COUNT(*)::int FROM rh_documentos d JOIN rh_colaboradores r ON r.id=d.colaborador_id WHERE r.entidade_id=ANY($1::uuid[]) AND d.substituido_por IS NULL AND d.vencimento<$2::date AND EXISTS(SELECT 1 FROM rh_vinculos v WHERE v.colaborador_id=r.id AND v.inicio<=$2::date AND (v.fim IS NULL OR v.fim>$2::date))) docs_vencidos,
 (SELECT COUNT(*)::int FROM rh_documentos d JOIN rh_colaboradores r ON r.id=d.colaborador_id WHERE r.entidade_id=ANY($1::uuid[]) AND d.substituido_por IS NULL AND d.vencimento BETWEEN $2::date AND $2::date+COALESCE((SELECT dias_alerta FROM rh_parametros WHERE entidade_id=r.entidade_id),30) AND EXISTS(SELECT 1 FROM rh_vinculos v WHERE v.colaborador_id=r.id AND v.inicio<=$2::date AND (v.fim IS NULL OR v.fim>$2::date))) docs_vencendo,
 (SELECT COUNT(*)::int FROM rh_escalas s JOIN rh_colaboradores r ON r.id=s.colaborador_id WHERE r.entidade_id=ANY($1::uuid[]) AND s.situacao<>'cancelada' AND s.inicio::date<=$2::date AND s.fim>$2::date) escalas
 FROM rh_colaboradores c WHERE c.entidade_id=ANY($1::uuid[])`,[ents,ref]))!;
}
export async function dadosRH(u:Usuario,q:string,ref:string){
 exigir(u);const ents=await idsEntidades(u);
 const [entidades,centros,locais,colaboradores,parceiros,escalas,resumo,parametros]=await Promise.all([
  entidadesDoUsuario(u),query<{id:string;nome:string}>("SELECT id,nome FROM centros_custo WHERE ativo AND (entidade_id IS NULL OR entidade_id=ANY($1::uuid[])) ORDER BY nome",[ents]),
  query<{id:string;nome:string}>("SELECT id,nome FROM pat_imoveis WHERE entidade_id=ANY($1::uuid[]) AND situacao IN ('em_uso','disponivel') ORDER BY nome",[ents]),
  query<{id:string;nome:string;entidade:string;entidade_id:string;matricula:string|null}>(`SELECT c.id,p.nome,e.nome_curto entidade,c.entidade_id,c.matricula FROM rh_colaboradores c JOIN parceiros p ON p.id=c.parceiro_id JOIN entidades e ON e.id=c.entidade_id WHERE c.entidade_id=ANY($1::uuid[]) ORDER BY p.nome`,[ents]),
  q.trim().length>=2?query<{id:string;nome:string;documento:string|null}>("SELECT id,nome,CASE WHEN documento IS NULL THEN NULL ELSE right(documento,4) END documento FROM parceiros WHERE tipo_pessoa='PF' AND ativo AND (nome ILIKE $1 OR documento=$2) ORDER BY nome LIMIT 80",["%"+q.trim().replace(/[%_]/g,"")+"%",q.replace(/\D/g,"")]):Promise.resolve([]),
  query<{id:string;nome:string;local:string;centro:string|null;inicio:string;fim:string;situacao:string;observacao:string|null}>(`SELECT s.id,p.nome,i.nome local,(SELECT cc.nome FROM rh_vinculos v JOIN centros_custo cc ON cc.id=v.centro_custo_id WHERE v.colaborador_id=r.id AND v.inicio<=s.inicio::date AND (v.fim IS NULL OR v.fim>s.inicio::date) ORDER BY v.inicio DESC LIMIT 1) centro,to_char(s.inicio,'YYYY-MM-DD"T"HH24:MI') inicio,to_char(s.fim,'YYYY-MM-DD"T"HH24:MI') fim,s.situacao,s.observacao FROM rh_escalas s JOIN rh_colaboradores r ON r.id=s.colaborador_id JOIN parceiros p ON p.id=r.parceiro_id JOIN pat_imoveis i ON i.id=s.local_id WHERE r.entidade_id=ANY($1::uuid[]) AND s.inicio<$2::date+7 AND s.fim>$2::date ORDER BY s.inicio LIMIT 500`,[ents,ref]),resumoRH(u,ref),query<{entidade_id:string;dias_alerta:number}>("SELECT entidade_id,dias_alerta FROM rh_parametros WHERE entidade_id=ANY($1::uuid[])",[ents])
 ]);return {entidades,centros,locais,colaboradores,parceiros,escalas,resumo,parametros};
}
export async function detalheRH(u:Usuario,id:string){
 exigir(u);if(!uuid.safeParse(id).success)return null;const ents=await idsEntidades(u);
 const c=await one<{id:string;nome:string;matricula:string|null;entidade:string;entidade_id:string;parceiro_id:string}>("SELECT c.id,p.nome,c.matricula,e.nome_curto entidade,c.entidade_id,c.parceiro_id FROM rh_colaboradores c JOIN parceiros p ON p.id=c.parceiro_id JOIN entidades e ON e.id=c.entidade_id WHERE c.id=$1 AND c.entidade_id=ANY($2::uuid[])",[id,ents]);if(!c)return null;
 const [vinculos,documentos,contratos,centros]=await Promise.all([
  query<{id:string;tipo:string;funcao:string;centro:string;inicio:string;fim:string|null;contrato_id:string|null;observacao:string|null}>("SELECT v.id,v.tipo,v.funcao,cc.nome centro,v.inicio::text,v.fim::text,v.contrato_id,v.observacao FROM rh_vinculos v JOIN centros_custo cc ON cc.id=v.centro_custo_id WHERE v.colaborador_id=$1 ORDER BY v.inicio DESC",[id]),
  query<{id:string;tipo:string;emissao:string|null;vencimento:string|null;arquivo_nome:string|null;substituido_por:string|null}>("SELECT id,tipo,emissao::text,vencimento::text,arquivo_nome,substituido_por FROM rh_documentos WHERE colaborador_id=$1 ORDER BY criado_em DESC",[id]),
  query<{id:string;nome:string}>("SELECT DISTINCT k.id,k.numero nome FROM jur_contratos k JOIN jur_partes p ON p.contrato_id=k.id WHERE k.entidade_id=$1 AND p.parceiro_id=$2 ORDER BY nome",[c.entidade_id,c.parceiro_id]),
  query<{id:string;nome:string}>("SELECT id,nome FROM centros_custo WHERE ativo AND (entidade_id IS NULL OR entidade_id=$1) ORDER BY nome",[c.entidade_id])
 ]);return {c,vinculos,documentos,contratos,centros};
}
export async function documentoRH(u:Usuario,id:string){
 exigir(u);if(!uuid.safeParse(id).success)return null;
 return one<{arquivo:Buffer;arquivo_nome:string;arquivo_mime:string}>("SELECT d.arquivo,d.arquivo_nome,d.arquivo_mime FROM rh_documentos d JOIN rh_colaboradores c ON c.id=d.colaborador_id WHERE d.id=$1 AND c.entidade_id=ANY($2::uuid[]) AND d.arquivo IS NOT NULL",[id,await idsEntidades(u)]);
}

export async function configurarRH(u:Usuario,entidade:string,dias:number){
 exigir(u);uuid.parse(entidade);z.number().int().min(1).max(365).parse(dias);
 if(!(await idsEntidades(u)).includes(entidade))throw new ErroRH("Entidade fora do acesso.");
 return transaction(async c=>{await c.query("INSERT INTO rh_parametros(entidade_id,dias_alerta,atualizado_por) VALUES($1,$2,$3) ON CONFLICT(entidade_id) DO UPDATE SET dias_alerta=EXCLUDED.dias_alerta,atualizado_por=EXCLUDED.atualizado_por,atualizado_em=now()",[entidade,dias,u.id]);await auditar(c,u,"parametros",entidade,{dias});});
}
