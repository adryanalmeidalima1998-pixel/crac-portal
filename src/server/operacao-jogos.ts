import "server-only";
import { z } from "zod";
import { query,one,transaction } from "./db";
import { idsEntidades } from "./entidades";
import { listarTemporadas,temporadaAtual } from "./configuracao";
import type { Usuario } from "./auth";
import { permite } from "@/lib/permissoes";
import { departamentosDe,gerenciaOperacao,podeOperacao,tarefasParaMando,prazoTarefa,STATUS_OPERACAO,type Departamento,type StatusOperacao } from "@/lib/operacao-jogos";
export class ErroOperacao extends Error {}
const uuid=z.string().uuid();
const checar=(u:Usuario)=>{if(!podeOperacao(u.perfil))throw new ErroOperacao("Seu perfil não possui acesso à operação.");};
type JogoOp={id:string;entidade_id:string;data:string;horario:string|null;adversario:string;local:string|null;competicao:string|null;mando:string;status:string;aberto:boolean;orcamento_estimado:number|null;justificativa_orcamento:string|null};
const jogoSQL=`SELECT j.id,e.entidade_id,j.data::text data,to_char(j.horario,'HH24:MI') horario,j.adversario,j.local,j.competicao,j.mando,j.status,o.jogo_id IS NOT NULL aberto,o.orcamento_estimado::float orcamento_estimado,o.justificativa_orcamento FROM fut_jogos j JOIN fut_equipes e ON e.id=j.equipe_id LEFT JOIN op_jogos o ON o.jogo_id=j.id`;
const escopo="e.codigo='PRO' AND e.tipo='profissional' AND e.entidade_id=ANY($1::uuid[])";
export async function listarOperacoes(u:Usuario,anoInput?:string){
 checar(u);const [ents,ts,atual]=await Promise.all([idsEntidades(u),listarTemporadas(),temporadaAtual()]);
 const ano=ts.find(t=>String(t.ano)===anoInput)?.ano??atual,t=ts.find(t=>t.ano===ano);
 const jogos=await query<JogoOp>(jogoSQL+" WHERE "+escopo+" AND j.data BETWEEN $2::date AND $3::date ORDER BY j.data,j.horario NULLS LAST",[ents,t?.inicio??(ano-1)+"-11-01",t?.fim??ano+"-10-31"]);
 const tarefas=await query<{jogo_id:string;status:StatusOperacao;somente_casa:boolean;departamento:Departamento}>(`SELECT jogo_id,status,somente_casa,departamento FROM op_jogo_tarefas WHERE jogo_id=ANY($1::uuid[]) AND departamento=ANY($2::text[])`,[jogos.map(j=>j.id),departamentosDe(u.perfil)]);
 return {ano,temporadas:ts,jogos:jogos.map(j=>({...j,...(!podeOrcamentoJogo(u.perfil)?{orcamento_estimado:null,justificativa_orcamento:null}:{}),tarefas:tarefas.filter(x=>x.jogo_id===j.id&&(!x.somente_casa||j.mando==="casa"))}))};
}
export async function obterOperacao(u:Usuario,id:string){
 checar(u);if(!uuid.safeParse(id).success)return null;
 const ents=await idsEntidades(u),j=await one<JogoOp>(jogoSQL+" WHERE "+escopo+" AND j.id=$2",[ents,id]);if(!j)return null;
 const [tarefas,usuarios,hist,docs]=await Promise.all([
  query<{id:string;departamento:Departamento;titulo:string;offset_horas:number;status:StatusOperacao;responsavel_id:string|null;responsavel:string|null;observacao:string|null;evidencia:string|null;atualizado:string;somente_casa:boolean}>(`SELECT t.id,t.departamento,t.titulo,t.offset_horas,t.status,t.responsavel_id,us.nome responsavel,t.observacao,t.evidencia,to_char(t.atualizado_em AT TIME ZONE 'America/Sao_Paulo','DD/MM/YYYY HH24:MI') atualizado,t.somente_casa FROM op_jogo_tarefas t LEFT JOIN usuarios us ON us.id=t.responsavel_id WHERE jogo_id=$1 AND departamento=ANY($2::text[]) AND (NOT somente_casa OR $3='casa') ORDER BY t.offset_horas,t.titulo`,[id,departamentosDe(u.perfil),j.mando]),
  gerenciaOperacao(u.perfil)?query<{id:string;nome:string;perfil:Usuario["perfil"]}>(`SELECT DISTINCT u.id,u.nome,u.perfil FROM usuarios u LEFT JOIN usuario_entidades ue ON ue.usuario_id=u.id WHERE u.ativo AND (ue.entidade_id=$1 OR u.perfil='admin') ORDER BY u.nome`,[j.entidade_id]):Promise.resolve([]),
  query<{acao:string;usuario:string|null;quando:string;departamento:string|null;titulo:string|null;status:string|null;motivo:string|null}>(`SELECT a.acao,u.nome usuario,to_char(a.criado_em AT TIME ZONE 'America/Sao_Paulo','DD/MM/YYYY HH24:MI') quando,a.detalhes->>'departamento' departamento,a.detalhes->>'titulo' titulo,a.detalhes->>'status' status,a.detalhes->>'observacao' motivo FROM auditoria a LEFT JOIN usuarios u ON u.id=a.usuario_id WHERE a.alvo=$1 AND a.acao LIKE 'operacao.%' AND ($2::boolean OR a.detalhes->>'departamento'=ANY($3::text[]) OR ($4::boolean AND a.acao IN ('operacao.orcamento','operacao.vincular','operacao.desvincular'))) AND (a.acao NOT IN ('operacao.orcamento','operacao.vincular','operacao.desvincular') OR $4::boolean) ORDER BY a.criado_em DESC LIMIT 60`,[id,gerenciaOperacao(u.perfil),departamentosDe(u.perfil),podeOrcamentoJogo(u.perfil)]),
  podeVincular(u.perfil)?documentosJogo(id,j.entidade_id).then(ds=>ds.filter(d=>tiposDocumento(u.perfil).includes(d.tipo))):Promise.resolve([]),
 ]);
 return {j:podeOrcamentoJogo(u.perfil)?j:{...j,orcamento_estimado:null,justificativa_orcamento:null},tarefas:tarefas.map(t=>({...t,prazo:prazoTarefa(j.data,j.horario,t.offset_horas)})),usuarios,hist,docs};
}
export const tiposDocumento=(p:Usuario["perfil"])=>[...permite(p,"cmp.requisicoes","ver_todas")?["requisicao"]:[],...permite(p,"cmp.pedidos","ver_todas")?["pedido"]:[],...permite(p,"fin.titulos","ver")?["titulo"]:[]];
export const podeOrcamentoJogo=(p:Usuario["perfil"])=>["admin","presidencia","financeiro"].includes(p);
export const podeVincular=(p:Usuario["perfil"])=>["admin","presidencia","financeiro","compras"].includes(p)&&tiposDocumento(p).length>0;
async function documentosJogo(id:string,entidade:string){
 return query<{id:string;tipo:string;documento_id:string;numero:string;descricao:string;status:string;valor:number;saldo:number|null}>(`SELECT v.id,'requisicao' tipo,r.id::text documento_id,r.numero,r.justificativa descricao,r.status,r.valor_compra_estimado::float valor,NULL::float saldo FROM op_jogo_documentos v JOIN cmp_requisicoes r ON r.id=v.requisicao_id WHERE v.jogo_id=$1 AND r.entidade_id=$2
 UNION ALL SELECT v.id,'pedido',p.id::text,p.numero,pa.nome,p.status,p.total::float,NULL::float FROM op_jogo_documentos v JOIN cmp_pedidos p ON p.id=v.pedido_id JOIN parceiros pa ON pa.id=p.fornecedor_id WHERE v.jogo_id=$1 AND p.entidade_id=$2
 UNION ALL SELECT v.id,'titulo',t.id::text,t.numero,t.descricao,CASE WHEN t.cancelado_em IS NOT NULL THEN 'cancelado' ELSE 'registrado' END,t.valor_total::float,(SELECT COALESCE(SUM(p.valor-COALESCE((SELECT SUM(b.valor) FROM fin_baixas b WHERE b.parcela_id=p.id AND b.estornada_em IS NULL),0)),0)::float FROM fin_parcelas p WHERE p.titulo_id=t.id) FROM op_jogo_documentos v JOIN fin_titulos t ON t.id=v.titulo_id WHERE v.jogo_id=$1 AND t.entidade_id=$2`,[id,entidade]);
}
export async function abrirOperacao(u:Usuario,id:string){
 checar(u);if(!gerenciaOperacao(u.perfil)||!uuid.safeParse(id).success)throw new ErroOperacao("Sem permissão para abrir operação.");
 const ents=await idsEntidades(u);
 await transaction(async c=>{
  const j=(await c.query<JogoOp>(jogoSQL+" WHERE "+escopo+" AND j.id=$2 FOR UPDATE OF j",[ents,id])).rows[0];
  if(!j||j.status==="cancelado")throw new ErroOperacao("Partida indisponível.");
  const r=await c.query("INSERT INTO op_jogos(jogo_id,aberto_por) VALUES($1,$2) ON CONFLICT DO NOTHING",[id,u.id]);
  // Registra todo o modelo (tarefas de casa são ocultadas em jogo fora). Assim uma mudança de mando não perde tarefas.
  for(const t of tarefasParaMando("casa")) await c.query("INSERT INTO op_jogo_tarefas(jogo_id,chave,departamento,titulo,offset_horas,somente_casa,atualizado_por) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING",[id,t.chave,t.departamento,t.titulo,t.offset_horas,!!t.somente_casa,u.id]);
  if(r.rowCount)await c.query("INSERT INTO auditoria(usuario_id,acao,alvo,detalhes) VALUES($1,'operacao.abrir',$2,'{}')",[u.id,id]);
 });
}
export const TarefaForm=z.object({jogo:uuid,tarefa:uuid,status:z.enum(Object.keys(STATUS_OPERACAO) as [StatusOperacao,...StatusOperacao[]]),responsavel:z.union([uuid,z.literal("")]).optional(),observacao:z.string().trim().max(2000),evidencia:z.string().trim().max(1000)});
export async function atualizarTarefa(u:Usuario,d:z.infer<typeof TarefaForm>){
 checar(u);const ents=await idsEntidades(u),gestor=gerenciaOperacao(u.perfil);
 if(["bloqueado","dispensado"].includes(d.status)&&d.observacao.length<5)throw new ErroOperacao("Informe o motivo do bloqueio ou da dispensa.");
 if(d.status==="dispensado"&&!gestor)throw new ErroOperacao("Apenas o gestor pode dispensar uma tarefa.");
 await transaction(async c=>{
 const t=(await c.query<{departamento:Departamento;titulo:string;responsavel_id:string|null;entidade_id:string;status:StatusOperacao;somente_casa:boolean;mando:string;jstatus:string}>(`SELECT t.departamento,t.titulo,t.responsavel_id,e.entidade_id,t.status,t.somente_casa,j.mando,j.status jstatus FROM op_jogo_tarefas t JOIN fut_jogos j ON j.id=t.jogo_id JOIN fut_equipes e ON e.id=j.equipe_id WHERE e.entidade_id=ANY($1::uuid[]) AND e.codigo='PRO' AND t.jogo_id=$2 AND t.id=$3 FOR UPDATE OF t,j`,[ents,d.jogo,d.tarefa])).rows[0];
 if(!t||t.jstatus==="cancelado"||(t.somente_casa&&t.mando!=="casa")||!departamentosDe(u.perfil).includes(t.departamento))throw new ErroOperacao("Tarefa indisponível para seu acesso.");
 if(!gestor&&(t.status==="dispensado"||(t.responsavel_id&&t.responsavel_id!==u.id)))throw new ErroOperacao("Tarefa atribuída a outro responsável ou dispensada.");
 const resp=gestor?(d.responsavel||null):t.responsavel_id??u.id;
 if(resp&&gestor){const r=(await c.query<{perfil:Usuario["perfil"]}>(`SELECT u.perfil FROM usuarios u WHERE u.id=$1 AND u.ativo AND (u.perfil='admin' OR EXISTS(SELECT 1 FROM usuario_entidades ue WHERE ue.usuario_id=u.id AND ue.entidade_id=$2))`,[resp,t.entidade_id])).rows[0];if(!r||!departamentosDe(r.perfil).includes(t.departamento))throw new ErroOperacao("Responsável não habilitado para este departamento.");}
 await c.query(`UPDATE op_jogo_tarefas SET status=$2,responsavel_id=$3,observacao=$4,evidencia=$5,atualizado_por=$6,atualizado_em=now(),concluido_em=CASE WHEN $2='concluido' THEN COALESCE(concluido_em,now()) ELSE NULL END WHERE id=$1`,[d.tarefa,d.status,resp,d.observacao||null,d.evidencia||null,u.id]);
 await c.query("INSERT INTO auditoria(usuario_id,acao,alvo,detalhes) VALUES($1,'operacao.tarefa',$2,$3)",[u.id,d.jogo,JSON.stringify({tarefa:d.tarefa,departamento:t.departamento,titulo:t.titulo,anterior:t.status,status:d.status,responsavel_id:resp,observacao:d.observacao,evidencia:d.evidencia})]);
 });
}
export async function vincularDocumento(u:Usuario,jogo:string,tipo:string,numero:string){
 checar(u);if(!podeVincular(u.perfil)||!uuid.safeParse(jogo).success)throw new ErroOperacao("Sem permissão para vincular.");
 const tabelas={requisicao:["cmp_requisicoes","requisicao_id"],pedido:["cmp_pedidos","pedido_id"],titulo:["fin_titulos","titulo_id"]} as const;
 if(!Object.hasOwn(tabelas,tipo)||!tiposDocumento(u.perfil).includes(tipo)||!numero.trim())throw new ErroOperacao("Informe tipo e número do documento.");
 const [tab,col]=tabelas[tipo as keyof typeof tabelas],ents=await idsEntidades(u);
 await transaction(async c=>{
 const j=(await c.query<{entidade_id:string}>(jogoSQL+" WHERE "+escopo+" AND j.id=$2 AND o.jogo_id IS NOT NULL AND j.status<>'cancelado' FOR UPDATE OF j",[ents,jogo])).rows[0];
 if(!j)throw new ErroOperacao("Abra a operação da partida antes de vincular.");
 const d=(await c.query<{id:string}>(`SELECT id FROM ${tab} WHERE entidade_id=$1 AND upper(numero)=upper($2) ${tipo==="titulo"?"AND tipo='pagar'":""}`,[j.entidade_id,numero.trim()])).rows[0];
 if(!d)throw new ErroOperacao("Documento não encontrado nesta entidade (títulos devem ser a pagar).");
 const r=await c.query(`INSERT INTO op_jogo_documentos(jogo_id,${col},criado_por) VALUES($1,$2,$3) ON CONFLICT DO NOTHING`,[jogo,d.id,u.id]);
 if(!r.rowCount)throw new ErroOperacao("Documento já vinculado a uma partida.");
 await c.query("INSERT INTO auditoria(usuario_id,acao,alvo,detalhes) VALUES($1,'operacao.vincular',$2,$3)",[u.id,jogo,JSON.stringify({tipo,numero})]);
 });
}

export async function alertasOperacao(u:Usuario){
 if(!podeOperacao(u.perfil))return [];
 const ents=await idsEntidades(u);
 const [r]=await query<{sem_operacao:number;bloqueadas:number;atrasadas:number}>(`WITH jogos AS (
  SELECT j.id,j.data,j.horario,j.mando,o.jogo_id IS NOT NULL aberto FROM fut_jogos j JOIN fut_equipes e ON e.id=j.equipe_id LEFT JOIN op_jogos o ON o.jogo_id=j.id
  WHERE e.codigo='PRO' AND e.tipo='profissional' AND e.entidade_id=ANY($1::uuid[]) AND j.status NOT IN ('cancelado','adiado') AND j.data BETWEEN ((now() AT TIME ZONE 'America/Sao_Paulo')::date-2) AND ((now() AT TIME ZONE 'America/Sao_Paulo')::date+7)
 ) SELECT (SELECT COUNT(*)::int FROM jogos WHERE NOT aberto AND data >= (now() AT TIME ZONE 'America/Sao_Paulo')::date) sem_operacao,
 COUNT(*) FILTER (WHERE t.status='bloqueado')::int bloqueadas,
 COUNT(*) FILTER (WHERE t.status NOT IN ('concluido','dispensado') AND (CASE WHEN j.horario IS NULL THEN (j.data+interval '12 hours'+make_interval(hours=>t.offset_horas))::date < (now() AT TIME ZONE 'America/Sao_Paulo')::date ELSE j.data+j.horario+make_interval(hours=>t.offset_horas) < (now() AT TIME ZONE 'America/Sao_Paulo') END))::int atrasadas
 FROM jogos j JOIN op_jogo_tarefas t ON t.jogo_id=j.id WHERE t.departamento=ANY($2::text[]) AND (NOT t.somente_casa OR j.mando='casa')`,[ents,departamentosDe(u.perfil)]);
 const out:{id:string;titulo:string;detalhe:string;href:string;nivel:"alerta"|"atencao";qtd:number;modulo:string}[]=[];
 if(gerenciaOperacao(u.perfil)&&r.sem_operacao)out.push({id:"op-sem-checklist",titulo:"Jogos próximos sem operação iniciada",detalhe:"Abrir o checklist operacional dos próximos sete dias.",href:"/operacao",nivel:"atencao",qtd:r.sem_operacao,modulo:"Operação de partidas"});
 if(r.bloqueadas)out.push({id:"op-bloqueios",titulo:"Tarefas operacionais bloqueadas",detalhe:"Verificar as partidas da semana e as últimas 48 horas.",href:"/operacao?filtro=todos",nivel:"alerta",qtd:r.bloqueadas,modulo:"Operação de partidas"});
 if(r.atrasadas)out.push({id:"op-atrasos",titulo:"Tarefas operacionais em atraso",detalhe:"Prazos operacionais vencidos nas partidas da semana.",href:"/operacao?filtro=todos",nivel:"alerta",qtd:r.atrasadas,modulo:"Operação de partidas"});
 return out;
}

export async function orcarJogo(u:Usuario,jogo:string,valor:number|null,justificativa:string){
 if(!podeOrcamentoJogo(u.perfil)||!uuid.safeParse(jogo).success)throw new ErroOperacao("Sem permissão para estimar orçamento.");
 if(valor!==null&&(!Number.isFinite(valor)||valor<0||valor>999999999999.99))throw new ErroOperacao("Informe um valor válido.");
 if(justificativa.length<5||justificativa.length>1000)throw new ErroOperacao("Informe a justificativa da estimativa.");
 const ents=await idsEntidades(u);
 await transaction(async c=>{
  const j=(await c.query<JogoOp>(jogoSQL+" WHERE "+escopo+" AND j.id=$2 AND o.jogo_id IS NOT NULL AND j.status<>'cancelado' FOR UPDATE OF j",[ents,jogo])).rows[0];if(!j)throw new ErroOperacao("Operação indisponível.");
  await c.query("UPDATE op_jogos SET orcamento_estimado=$2,justificativa_orcamento=$3 WHERE jogo_id=$1",[jogo,valor,justificativa]);
  await c.query("INSERT INTO auditoria(usuario_id,acao,alvo,detalhes) VALUES($1,'operacao.orcamento',$2,$3)",[u.id,jogo,JSON.stringify({titulo:"Estimativa financeira atualizada",antes:j.orcamento_estimado,depois:valor,observacao:justificativa})]);
 });
}
export async function desvincularDocumento(u:Usuario,jogo:string,vinculo:string){
 if(!podeVincular(u.perfil)||!uuid.safeParse(jogo).success||!uuid.safeParse(vinculo).success)throw new ErroOperacao("Sem permissão.");
 const ents=await idsEntidades(u);
 await transaction(async c=>{
  const j=(await c.query<JogoOp>(jogoSQL+" WHERE "+escopo+" AND j.id=$2 AND o.jogo_id IS NOT NULL AND j.status<>'cancelado' FOR UPDATE OF j",[ents,jogo])).rows[0];
  if(!j)throw new ErroOperacao("Operação indisponível.");
  const r=(await c.query<{tipo:string;numero:string}>(`SELECT CASE WHEN v.requisicao_id IS NOT NULL THEN 'requisicao' WHEN v.pedido_id IS NOT NULL THEN 'pedido' ELSE 'titulo' END tipo,COALESCE(r.numero,p.numero,t.numero) numero FROM op_jogo_documentos v LEFT JOIN cmp_requisicoes r ON r.id=v.requisicao_id LEFT JOIN cmp_pedidos p ON p.id=v.pedido_id LEFT JOIN fin_titulos t ON t.id=v.titulo_id WHERE v.id=$1 AND v.jogo_id=$2 AND COALESCE(r.entidade_id,p.entidade_id,t.entidade_id)=$3 FOR UPDATE OF v`,[vinculo,jogo,j.entidade_id])).rows[0];
  if(!r||!tiposDocumento(u.perfil).includes(r.tipo))throw new ErroOperacao("Vínculo não disponível.");
  await c.query("DELETE FROM op_jogo_documentos WHERE id=$1",[vinculo]);
  await c.query("INSERT INTO auditoria(usuario_id,acao,alvo,detalhes) VALUES($1,'operacao.desvincular',$2,$3)",[u.id,jogo,JSON.stringify({titulo:"Documento desvinculado",numero:r.numero,tipo:r.tipo})]);
 });
}
