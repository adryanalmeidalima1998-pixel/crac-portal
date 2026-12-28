import "server-only";
import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { z } from "zod";
import { hashPassword, hashToken, newSessionToken } from "@/lib/password";
import { loteConvites, setores, telefoneBR } from "@/lib/convites";
import { restritos, type Perfil } from "@/lib/permissoes";
import { query, transaction } from "./db";
import { rotinaDisponivel } from "./esquema-rotina";
import type { Usuario } from "./auth";

// Credenciais provisórias de contas inativas. O verificador de login só aceita scrypt.
// Cada transição troca a versão. A aprovação retira o prefixo e destrói o convite.
const duracao = 48*60*60*1000;
export const marcador = "convite1:";
function gerar(telefone:string) {
  const segredo=newSessionToken(), versao=randomUUID();
  return { segredo, credencial:marcador+"aberto:"+versao+":"+(Date.now()+duracao)+":"+hashToken(segredo+"."+telefone) };
}
async function admin(c:PoolClient,u:Usuario) {
  if (u.perfil!=="admin" || u.trocar_senha || !(await c.query(
    "SELECT 1 FROM usuarios WHERE id=$1 AND ativo AND perfil='admin' AND NOT trocar_senha FOR SHARE",[u.id])).rowCount)
    throw Error("Acesso encerrado.");
}
async function evento(c:PoolClient,autor:string|null,id:string,acao:string,info:object={}) {
  await c.query("INSERT INTO auditoria(usuario_id,acao,alvo,detalhes) VALUES($1,$2,$3,$4)",
    [autor,"usuario.convite."+acao,id,info]);
}
export async function emitir(u:Usuario, dados:unknown) {
  const xs=loteConvites.parse(dados);
  if(xs.some(x=>restritos.includes(x.perfil)) && !(await rotinaDisponivel())) throw Error("Setor indisponível.");
  return transaction(async c=>{
    await admin(c,u);
    await c.query("SELECT pg_advisory_xact_lock(hashtext('usuarios.convites'))");
    const emitidos:{email:string;codigo:string|null}[]=[];
    for(const x of xs) {
      const {segredo,credencial}=gerar(x.telefone);
      const {rows}=await c.query<{id:string}>(`INSERT INTO usuarios(nome,email,perfil,senha_hash,ativo,trocar_senha)
        SELECT $1,$2,$3,$4,false,true FROM entidades WHERE ativa AND id=$5
        AND NOT EXISTS (SELECT 1 FROM usuarios WHERE lower(trim(nome))=lower($1::text))
        ON CONFLICT(email) DO NOTHING RETURNING id`,[x.nome,x.email,x.perfil,credencial,x.entidade]);
      const id=rows[0]?.id;
      if(id) {
        await c.query("INSERT INTO usuario_entidades(usuario_id,entidade_id) VALUES ($1,$2)",[id,x.entidade]);
        await evento(c,u.id,id,"emitido",{perfil:x.perfil,entidade:x.entidade});
      }
      emitidos.push({email:x.email,codigo:id?id+"."+segredo:null});
    }
    return emitidos;
  });
}
const pedido=z.object({codigo:z.string().regex(/^[0-9a-f-]{36}\.[\w-]{43}$/),
  telefone:z.string().max(32).transform(telefoneBR).refine(Boolean),
  senha:z.string().min(12).max(128).refine(s=>s.trim().length>=12),confirmacao:z.string().max(128)})
  .refine(d=>d.senha===d.confirmacao);
export async function solicitar(dados:unknown) {
  const p=pedido.safeParse(dados);
  if(!p.success)return null;
  const [id,segredo]=p.data.codigo.split(".");
  if(!z.uuid().safeParse(id).success)return null;
  const prova=hashToken(segredo+"."+p.data.telefone);
  return transaction(async c=>{
    const {rows}=await c.query<{email:string;senha_hash:string}>(`SELECT email,senha_hash FROM usuarios
      WHERE id=$1 AND NOT ativo AND trocar_senha AND senha_hash LIKE 'convite1:aberto:%'
      AND split_part(senha_hash,':',5)=$2 FOR UPDATE`,[id,prova]);
    const conta=rows[0];
    if(!conta || !(Number(conta.senha_hash.split(":")[3])>Date.now()))return null;
    const senha=await hashPassword(p.data.senha);
    await c.query("UPDATE usuarios SET senha_hash=$2 WHERE id=$1",[id,marcador+"revisao:"+randomUUID()+":"+senha]);
    await evento(c,null,id,"solicitado");
    return conta.email;
  });
}

export type Pendente={id:string;nome:string;email:string;perfil:Perfil;entidade:string;clube:string;
  status:"aberto"|"revisao"|"cancelado";versao:string;ate:string|null};
export async function pendentes(u:Usuario) {
  if(u.perfil!=="admin" || u.trocar_senha)return [];
  return query<Pendente>(`SELECT u.id,u.nome,u.email,u.perfil,e.id entidade,e.nome_curto clube,
    split_part(u.senha_hash,':',2) status,split_part(u.senha_hash,':',3) versao,
    CASE WHEN u.senha_hash LIKE 'convite1:aberto:%' THEN split_part(u.senha_hash,':',4) END ate
    FROM usuarios u JOIN usuario_entidades ue ON ue.usuario_id=u.id JOIN entidades e ON e.id=ue.entidade_id
    WHERE NOT u.ativo AND u.senha_hash LIKE 'convite1:%' ORDER BY (u.senha_hash LIKE 'convite1:revisao:%') DESC,u.nome`);
}
const operacao=z.object({id:z.uuid(),versao:z.uuid(),acao:z.enum(["aprovar","cancelar","reemitir"]),
  equipe:z.uuid().optional(),telefone:z.string().max(32).optional(),conferi:z.literal("sim").optional()});
export async function decidir(u:Usuario, dados:unknown) {
  const d=operacao.parse(dados);
  return transaction(async c=>{
    await admin(c,u);
    const {rows}=await c.query<{perfil:Perfil;senha_hash:string;entidade:string}>(`SELECT perfil,senha_hash,e.id entidade
      FROM usuarios u JOIN usuario_entidades ue ON ue.usuario_id=u.id JOIN entidades e ON e.id=ue.entidade_id
      WHERE u.id=$1 AND NOT u.ativo AND u.trocar_senha AND u.senha_hash LIKE 'convite1:%'
      AND split_part(u.senha_hash,':',3)=$2 AND e.ativa FOR UPDATE OF u FOR SHARE OF e,ue`,[d.id,d.versao]);
    if(rows.length!==1||!z.enum(setores).safeParse(rows[0].perfil).success)return null;
    const {perfil,senha_hash,entidade}=rows[0];
    let codigo:string|null=null;
    if(d.acao==="aprovar"){
      if(!d.conferi || !senha_hash.startsWith(marcador+"revisao:"))return null;
      const precisa=perfil==="comissao"||perfil==="fisioterapia";
      if(precisa!==!!d.equipe)return null;
      if(d.equipe && !(await c.query("SELECT 1 FROM fut_equipes WHERE id=$1 AND entidade_id=$2 AND ativa FOR SHARE",[d.equipe,entidade])).rowCount)return null;
      const senha=senha_hash.split(":").slice(3).join(":");
      if(!senha.startsWith("scrypt$"))return null;
      await c.query("DELETE FROM sessoes WHERE usuario_id=$1",[d.id]);
      await c.query("DELETE FROM fut_comissao WHERE usuario_id=$1",[d.id]);
      await c.query("DELETE FROM dm_equipes_autorizadas WHERE usuario=$1",[d.id]);
      await c.query("UPDATE usuarios SET senha_hash=$2, ativo=true, trocar_senha=false WHERE id=$1",[d.id,senha]);
      if(perfil==="fisioterapia")await c.query("INSERT INTO dm_equipes_autorizadas(usuario,equipe) VALUES($1,$2)",[d.id,d.equipe]);
      if(perfil==="comissao")await c.query("INSERT INTO fut_comissao(usuario_id,equipe_id,funcao) VALUES($1,$2,'comissao')",[d.id,d.equipe]);
    } else {
      let valor=marcador+"cancelado:"+randomUUID();
      if(d.acao==="reemitir"){
        const tel=telefoneBR(d.telefone??"");
        if(!tel || senha_hash.startsWith(marcador+"revisao:"))return null;
        const novo=gerar(tel);
        valor=novo.credencial;
        codigo=d.id+"."+novo.segredo;
      }
      await c.query("UPDATE usuarios SET senha_hash=$2 WHERE id=$1",[d.id,valor]);
    }
    await evento(c,u.id,d.id,d.acao,{perfil,entidade,equipe:d.equipe});
    return {codigo};
  });
}
