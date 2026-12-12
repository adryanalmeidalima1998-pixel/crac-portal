import "server-only";
import { z } from "zod";
import type { PoolClient } from "pg";
import { query,one,transaction } from "./db";
import type { Usuario } from "./auth";
import { idsEntidades } from "./entidades";
import { podeRH,podeOcupacaoAgregada,picoOcupacao,sobrepoe,dataValida } from "@/lib/rh";
import { ErroRH } from "./rh";
import { hojeBR } from "@/lib/periodo";
const uuid=z.string().uuid(),data=z.string().refine(dataValida,"Data inválida.");
const exigir=(u:Usuario)=>{if(!podeRH(u.perfil))throw new ErroRH("Sem acesso ao alojamento individual.");};
const trava=(c:PoolClient)=>c.query("SELECT pg_advisory_xact_lock(33812001)");
const log=(c:PoolClient,u:Usuario,acao:string,id:string,d:object)=>c.query("INSERT INTO auditoria(usuario_id,acao,alvo,detalhes) VALUES($1,$2,$3,$4)",[u.id,"alojamento."+acao,id,JSON.stringify(d)]);
type Quarto={id:string;imovel_id:string;entidade_id:string;capacidade:number;ativo:boolean;nome:string};
async function quarto(c:PoolClient,u:Usuario,id:string){
 const q=(await c.query<Quarto>("SELECT q.*,i.entidade_id FROM rh_quartos q JOIN pat_imoveis i ON i.id=q.imovel_id WHERE q.id=$1 AND i.entidade_id=ANY($2::uuid[]) AND i.situacao IN ('em_uso','disponivel') FOR UPDATE OF q",[id,await idsEntidades(u)])).rows[0];if(!q||!q.ativo)throw new ErroRH("Quarto indisponível.");return q;
}
export const QuartoForm=z.object({imovel:uuid,nome:z.string().trim().min(1).max(80),capacidade:z.coerce.number().int().min(1).max(100)});
export async function criarQuarto(u:Usuario,d:z.infer<typeof QuartoForm>){
 exigir(u);const ents=await idsEntidades(u);
 return transaction(async c=>{
  await trava(c);
  if(!(await c.query("SELECT id FROM pat_imoveis WHERE id=$1 AND entidade_id=ANY($2::uuid[]) AND categoria='alojamento' AND situacao IN ('em_uso','disponivel')",[d.imovel,ents])).rowCount)throw new ErroRH("Cadastre primeiro o imóvel como alojamento no Patrimônio.");
  const r=(await c.query<{id:string}>("INSERT INTO rh_quartos(imovel_id,nome,capacidade,criado_por) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING id",[d.imovel,d.nome,d.capacidade,u.id])).rows[0];if(!r)throw new ErroRH("Já existe quarto com este nome.");await log(c,u,"quarto",r.id,{});return r.id;
 });
}
export async function capacidadeQuarto(u:Usuario,id:string,cap:number,ativo:boolean){
 exigir(u);uuid.parse(id);z.number().int().min(1).max(100).parse(cap);return transaction(async c=>{
  await trava(c);
  const q=(await c.query<Quarto>("SELECT q.*,i.entidade_id FROM rh_quartos q JOIN pat_imoveis i ON i.id=q.imovel_id WHERE q.id=$1 AND i.entidade_id=ANY($2::uuid[]) FOR UPDATE OF q",[id,await idsEntidades(u)])).rows[0];if(!q)throw new ErroRH("Quarto não encontrado.");
  const h=hojeBR().iso;
  const xs=(await c.query<{inicio:string;fim:string|null}>("SELECT GREATEST(inicio,$2::date)::text inicio,fim::text FROM rh_ocupacoes WHERE quarto_id=$1 AND (fim IS NULL OR fim>$2::date)",[id,h])).rows;
  if(picoOcupacao(xs)>cap||(!ativo&&xs.length))throw new ErroRH("Há ocupações atuais ou futuras incompatíveis com a capacidade/situação.");
  await c.query("UPDATE rh_quartos SET capacidade=$2,ativo=$3 WHERE id=$1",[id,cap,ativo]);await log(c,u,"capacidade",id,{capacidade:cap,ativo});
 });
}
export const OcupacaoForm=z.object({quarto:uuid,ocupante:z.string().regex(/^(atleta:\d+|colaborador:[0-9a-f-]{36})$/i),inicio:data,fim:z.union([data,z.literal("")]).transform(v=>v||null)});
type Ocupante={atleta:number|null;colaborador:string|null;parceiro:string|null};
async function identidade(c:PoolClient,q:Quarto,ocupante:string):Promise<Ocupante>{
 const [tipo,id]=ocupante.split(":");
 if(tipo==="atleta"){
  const n=Number(id);if(!Number.isInteger(n)||n<=0||n>2147483647)throw new ErroRH("Atleta inválido.");
  const a=(await c.query<{id:number;parceiro_id:string|null}>("SELECT s.id,s.parceiro_id FROM squad s JOIN fut_vinculos v ON v.atleta_id=s.id JOIN fut_equipes e ON e.id=v.equipe_id WHERE s.id=$1 AND COALESCE(s.ativo,true) AND v.fim IS NULL AND e.codigo='PRO' AND e.entidade_id=$2",[n,q.entidade_id])).rows[0];
  if(!a)throw new ErroRH("Atleta sem vínculo profissional nesta entidade.");return {atleta:a.id,colaborador:null,parceiro:a.parceiro_id};
 }
 const a=(await c.query<{id:string;parceiro_id:string}>("SELECT id,parceiro_id FROM rh_colaboradores WHERE id=$1 AND entidade_id=$2",[uuid.parse(id),q.entidade_id])).rows[0];if(!a)throw new ErroRH("Colaborador fora da entidade.");return {atleta:null,colaborador:a.id,parceiro:a.parceiro_id};
}
async function inserir(c:PoolClient,u:Usuario,q:Quarto,p:Ocupante,inicio:string,fim:string|null){
 if(fim&&fim<=inicio)throw new ErroRH("Saída deve ser posterior à entrada.");
 const sobre=(await c.query("SELECT 1 FROM rh_ocupacoes o LEFT JOIN squad s ON s.id=o.atleta_id LEFT JOIN rh_colaboradores r ON r.id=o.colaborador_id WHERE (o.atleta_id=$1 OR o.colaborador_id=$2 OR ($3::uuid IS NOT NULL AND COALESCE(s.parceiro_id,r.parceiro_id)=$3)) AND o.inicio<COALESCE($5::date,'infinity'::date) AND COALESCE(o.fim,'infinity'::date)>$4::date",[p.atleta,p.colaborador,p.parceiro,inicio,fim])).rowCount;
 if(sobre)throw new ErroRH("Pessoa já possui ocupação nesse período. Use transferência.");
 if(p.colaborador&&!(await c.query("SELECT 1 FROM rh_vinculos WHERE colaborador_id=$1 AND inicio<=$2::date AND (fim IS NULL OR ( $3::date IS NOT NULL AND fim>=$3::date))",[p.colaborador,inicio,fim])).rowCount)throw new ErroRH("O período de alojamento não está coberto por vínculo de RH.");
 const xs=(await c.query<{inicio:string;fim:string|null}>("SELECT inicio::text,fim::text FROM rh_ocupacoes WHERE quarto_id=$1",[q.id])).rows.filter(x=>sobrepoe(x,{inicio,fim}));
 if(picoOcupacao([...xs,{inicio,fim}].map(x=>({inicio:x.inicio<inicio?inicio:x.inicio,fim:fim&&(!x.fim||x.fim>fim)?fim:x.fim})))>q.capacidade)throw new ErroRH("Capacidade excedida em pelo menos um dia do período.");
 const id=(await c.query<{id:string}>("INSERT INTO rh_ocupacoes(quarto_id,atleta_id,colaborador_id,inicio,fim,criado_por) VALUES($1,$2,$3,$4,$5,$6) RETURNING id",[q.id,p.atleta,p.colaborador,inicio,fim,u.id])).rows[0].id;await log(c,u,"entrada",id,{quarto:q.id,inicio,fim});return id;
}
export async function ocupar(u:Usuario,d:z.infer<typeof OcupacaoForm>){exigir(u);return transaction(async c=>{await trava(c);const q=await quarto(c,u,d.quarto);return inserir(c,u,q,await identidade(c,q,d.ocupante),d.inicio,d.fim);});}
export async function mudarOcupacao(u:Usuario,id:string,fim:string,novoQuarto:string|null,motivo:string){
 exigir(u);uuid.parse(id);data.parse(fim);if(motivo.trim().length<3||motivo.length>500)throw new ErroRH("Informe motivo.");
 return transaction(async c=>{
 await trava(c);
 const o=(await c.query<{id:string;quarto_id:string;atleta_id:number|null;colaborador_id:string|null;inicio:string;fim:string|null;entidade_id:string;parceiro_id:string|null}>(`SELECT o.id,o.quarto_id,o.atleta_id,o.colaborador_id,o.inicio::text,o.fim::text,i.entidade_id,COALESCE(s.parceiro_id,r.parceiro_id) parceiro_id FROM rh_ocupacoes o JOIN rh_quartos q ON q.id=o.quarto_id JOIN pat_imoveis i ON i.id=q.imovel_id LEFT JOIN squad s ON s.id=o.atleta_id LEFT JOIN rh_colaboradores r ON r.id=o.colaborador_id WHERE o.id=$1 AND i.entidade_id=ANY($2::uuid[]) FOR UPDATE OF o`,[id,await idsEntidades(u)])).rows[0];
 if(!o||fim<=o.inicio||(o.fim&&fim>=o.fim))throw new ErroRH("Data de saída inválida ou ocupação encerrada.");
 await c.query("UPDATE rh_ocupacoes SET fim=$2,motivo_saida=$3 WHERE id=$1",[id,fim,motivo.trim()]);
 await log(c,u,novoQuarto?"transferir":"saida",id,{fim,novoQuarto});
 if(novoQuarto){const q=await quarto(c,u,uuid.parse(novoQuarto));if(q.entidade_id!==o.entidade_id||q.id===o.quarto_id)throw new ErroRH("Escolha outro quarto da mesma entidade.");return inserir(c,u,q,{atleta:o.atleta_id,colaborador:o.colaborador_id,parceiro:o.parceiro_id},fim,o.fim);}
 });
}
export async function lotacaoUnidades(u:Usuario,ref=hojeBR().iso){
 if(!podeOcupacaoAgregada(u.perfil))throw new ErroRH("Sem acesso à lotação.");
 if(!dataValida(ref))throw new ErroRH("Data inválida.");
 return query<{id:string;unidade:string;capacidade:number;ocupados:number}>(`SELECT i.id,i.nome unidade,COALESCE(SUM(q.capacidade) FILTER (WHERE q.ativo),0)::int capacidade,COALESCE(SUM((SELECT COUNT(*) FROM rh_ocupacoes o WHERE o.quarto_id=q.id AND o.inicio<=$2::date AND (o.fim IS NULL OR o.fim>$2::date))),0)::int ocupados FROM pat_imoveis i LEFT JOIN rh_quartos q ON q.imovel_id=i.id WHERE i.categoria='alojamento' AND i.entidade_id=ANY($1::uuid[]) AND i.situacao<>'desativado' GROUP BY i.id,i.nome ORDER BY i.nome`,[await idsEntidades(u),ref]);
}
export async function dadosAlojamento(u:Usuario,ref=hojeBR().iso){
 exigir(u);const ents=await idsEntidades(u);
 const [unidades,imoveis,quartos,ocupantes,ocupacoes]=await Promise.all([
 lotacaoUnidades(u,ref),query<{id:string;nome:string}>("SELECT id,nome FROM pat_imoveis WHERE categoria='alojamento' AND entidade_id=ANY($1::uuid[]) AND situacao IN ('em_uso','disponivel') ORDER BY nome",[ents]),
 query<{id:string;nome:string;imovel:string;capacidade:number;ativo:boolean;ocupados:number}>("SELECT q.id,q.nome,i.nome imovel,q.capacidade,q.ativo,(SELECT COUNT(*)::int FROM rh_ocupacoes o WHERE o.quarto_id=q.id AND o.inicio<=$2::date AND (o.fim IS NULL OR o.fim>$2::date)) ocupados FROM rh_quartos q JOIN pat_imoveis i ON i.id=q.imovel_id WHERE i.entidade_id=ANY($1::uuid[]) ORDER BY i.nome,q.nome",[ents,ref]),
 query<{id:string;nome:string}>(`SELECT 'atleta:'||s.id id,s.nome||' · atleta' nome FROM squad s JOIN fut_vinculos v ON v.atleta_id=s.id JOIN fut_equipes e ON e.id=v.equipe_id WHERE v.fim IS NULL AND e.codigo='PRO' AND e.entidade_id=ANY($1::uuid[]) AND COALESCE(s.ativo,true) UNION ALL SELECT 'colaborador:'||c.id,p.nome||' · colaborador' FROM rh_colaboradores c JOIN parceiros p ON p.id=c.parceiro_id WHERE c.entidade_id=ANY($1::uuid[]) ORDER BY nome`,[ents]),
 query<{id:string;quarto_id:string;quarto:string;imovel:string;nome:string;atleta_id:number|null;colaborador_id:string|null;inicio:string;fim:string|null;motivo_saida:string|null}>(`SELECT o.id,o.quarto_id,q.nome quarto,i.nome imovel,COALESCE(s.nome,p.nome) nome,o.atleta_id,o.colaborador_id,o.inicio::text,o.fim::text,o.motivo_saida FROM rh_ocupacoes o JOIN rh_quartos q ON q.id=o.quarto_id JOIN pat_imoveis i ON i.id=q.imovel_id LEFT JOIN squad s ON s.id=o.atleta_id LEFT JOIN rh_colaboradores c ON c.id=o.colaborador_id LEFT JOIN parceiros p ON p.id=c.parceiro_id WHERE i.entidade_id=ANY($1::uuid[]) ORDER BY o.inicio DESC LIMIT 1000`,[ents])
 ]);return {unidades,imoveis,quartos,ocupantes,ocupacoes};
}

export async function alojamentoAtleta(u:Usuario,atleta:number){
 exigir(u);if(!Number.isInteger(atleta)||atleta<=0||atleta>2147483647)return [];
 return query<{unidade:string;quarto:string;inicio:string;fim:string|null}>(`SELECT i.nome unidade,q.nome quarto,o.inicio::text,o.fim::text FROM rh_ocupacoes o JOIN rh_quartos q ON q.id=o.quarto_id JOIN pat_imoveis i ON i.id=q.imovel_id WHERE o.atleta_id=$1 AND i.entidade_id=ANY($2::uuid[]) ORDER BY o.inicio DESC`,[atleta,await idsEntidades(u)]);
}
