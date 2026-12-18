import "server-only";
import { z } from "zod";
import type { Usuario } from "../auth";
import { query,transaction } from "../db";
import { idsEntidades } from "../entidades";
import { permite } from "@/lib/permissoes";
import { normalizarDocumento,cnpjValido } from "@/lib/documentos-fiscais";
import { ErroGerencial,exigirGerencial } from "./gerencial";
const opt=(n:number)=>z.string().trim().max(n).optional().transform(v=>v||null);
export const ContaForm=z.object({
 id:z.string().uuid().optional().or(z.literal("")).transform(v=>v||null),
 entidade_id:z.string().uuid(),nome:z.string().trim().min(2).max(100),banco:opt(100),codigo_banco:opt(15),agencia:opt(20),agencia_digito:opt(5),operacao:opt(20),numero_conta:opt(30),conta_digito:opt(5),
 tipo_conta:z.enum(["corrente","poupanca","pagamento","outra"]),titular:opt(160),titular_documento:opt(30).transform(v=>normalizarDocumento(v)||null),
 finalidade:z.enum(["operacional","fomento","outra"]),evidencia_titularidade:opt(500),
 saldo_inicial:z.coerce.number().min(-9999999999).max(9999999999),data_saldo_inicial:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal("")).transform(v=>v||null),
 saldo_validado:z.boolean(),confirmar:z.boolean(),ativa:z.boolean()
});
export async function listarContas(u:Usuario){
 exigirGerencial(u,"ver");return query<{id:string;entidade_id:string|null;entidade:string|null;nome:string;banco:string|null;codigo_banco:string|null;agencia:string|null;agencia_digito:string|null;operacao:string|null;numero_conta:string|null;conta_digito:string|null;tipo_conta:string|null;titular:string|null;titular_documento:string|null;finalidade:string|null;evidencia_titularidade:string|null;saldo_inicial:string;data_saldo_inicial:string|null;saldo_validado:boolean;ativo:boolean;verificada:boolean}>(
 `SELECT c.id,c.entidade_id,e.nome_curto entidade,c.nome,c.banco,c.codigo_banco,c.agencia,c.agencia_digito,c.operacao,c.numero_conta,c.conta_digito,c.tipo_conta,c.titular,c.titular_documento,c.finalidade,c.evidencia_titularidade,c.saldo_inicial::text,c.data_saldo_inicial::text,c.saldo_validado,c.ativo,c.verificada_em IS NOT NULL verificada FROM contas c LEFT JOIN entidades e ON e.id=c.entidade_id WHERE c.entidade_id=ANY($1::uuid[]) OR (c.entidade_id IS NULL AND $2) ORDER BY e.nome_curto,c.nome`,[await idsEntidades(u),u.perfil==="admin"]);
}
export async function salvarConta(u:Usuario,d:z.infer<typeof ContaForm>){
 if(u.trocar_senha||!permite(u.perfil,"fin.gerencial","orcar")||!(await idsEntidades(u)).includes(d.entidade_id))throw new ErroGerencial("Sem permissão para configurar esta conta.");
 if(d.saldo_validado&&!d.data_saldo_inicial)throw new ErroGerencial("Informe a data de referência do saldo.");
 if(d.ativa&&!d.confirmar)throw new ErroGerencial("Confirme a titularidade antes de ativar.");
 await transaction(async c=>{
  const e=(await c.query("SELECT cnpj,ativa,confirmada_em FROM entidades WHERE id=$1 FOR SHARE",[d.entidade_id])).rows[0];
  if(!e)throw new ErroGerencial("Entidade não encontrada.");
  if(d.confirmar&&(!e.ativa||!e.confirmada_em||!e.cnpj||!cnpjValido(e.cnpj)||d.titular_documento!==e.cnpj||!d.banco||!d.codigo_banco||!d.agencia||!d.numero_conta||!d.titular||!d.evidencia_titularidade||!d.saldo_validado))throw new ErroGerencial("Confirme a entidade, CNPJ do titular, dados bancários completos, evidência e saldo antes de ativar.");
  const antes=d.id?(await c.query("SELECT * FROM contas WHERE id=$1 FOR UPDATE",[d.id])).rows[0]:null;
  if(d.id&&(!antes||antes.entidade_id&&!(await idsEntidades(u)).includes(antes.entidade_id)))throw new ErroGerencial("Conta não encontrada.");
  if(antes){const usada=(await c.query("SELECT EXISTS(SELECT 1 FROM lancamentos WHERE conta_id=$1 UNION ALL SELECT 1 FROM fin_extrato_linhas WHERE conta_id=$1 UNION ALL SELECT 1 FROM fin_baixas WHERE conta_id=$1 UNION ALL SELECT 1 FROM fin_fontes WHERE conta_id=$1) usada",[d.id])).rows[0].usada;
   if(usada&&["entidade_id","codigo_banco","agencia","agencia_digito","operacao","numero_conta","conta_digito","titular_documento","finalidade"].some(k=>String(antes[k]??"")!==String(d[k as keyof typeof d]??"")))throw new ErroGerencial("Conta com histórico: não altere a identidade. Cadastre outra conta e mantenha o histórico.");
   if(usada&&(Number(antes.saldo_inicial)!==d.saldo_inicial||String(antes.data_saldo_inicial?.toISOString?.().slice(0,10)??antes.data_saldo_inicial??"")!==String(d.data_saldo_inicial??"")))throw new ErroGerencial("Saldo inicial com histórico exige saneamento específico.");
  }
  const vals=[d.entidade_id,d.nome,d.banco,d.codigo_banco,d.agencia,d.agencia_digito,d.operacao,d.numero_conta,d.conta_digito,d.tipo_conta,d.titular,d.titular_documento,d.finalidade,d.evidencia_titularidade,d.saldo_inicial,d.data_saldo_inicial,d.saldo_validado,d.ativa,d.confirmar,u.id];
  const r=d.id?await c.query("UPDATE contas SET entidade_id=$1,nome=$2,banco=$3,codigo_banco=$4,agencia=$5,agencia_digito=$6,operacao=$7,numero_conta=$8,conta_digito=$9,tipo_conta=$10,titular=$11,titular_documento=$12,finalidade=$13,evidencia_titularidade=$14,saldo_inicial=$15,data_saldo_inicial=$16,saldo_validado=$17,ativo=$18,verificada_em=CASE WHEN $19 THEN now() END,verificada_por=CASE WHEN $19 THEN $20::uuid END WHERE id=$21 RETURNING id",[...vals,d.id]):await c.query("INSERT INTO contas(entidade_id,nome,banco,codigo_banco,agencia,agencia_digito,operacao,numero_conta,conta_digito,tipo_conta,titular,titular_documento,finalidade,evidencia_titularidade,saldo_inicial,data_saldo_inicial,saldo_validado,ativo,verificada_em,verificada_por) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,CASE WHEN $19 THEN now() END,CASE WHEN $19 THEN $20::uuid END) RETURNING id",vals);
  await c.query("INSERT INTO auditoria(usuario_id,acao,alvo,detalhes) VALUES($1,'conta.configurar',$2,$3)",[u.id,r.rows[0].id,JSON.stringify({entidade:d.entidade_id,ativa:d.ativa,verificada:d.confirmar,saldo_validado:d.saldo_validado})]);
 });
}

import PizZip from "pizzip";
import { lerDadosBancarios } from "@/lib/finance/importar-contas";
import { createHash } from "node:crypto";
import { entidadesDoUsuario } from "../entidades";
export async function previaDocumentoContas(u:Usuario,arquivo:File){
 if(u.trocar_senha||!permite(u.perfil,"fin.gerencial","orcar"))throw new ErroGerencial("Sem permissão.");
 if(!arquivo.name.toLowerCase().endsWith(".docx")||arquivo.size>524288||arquivo.size<20)throw new ErroGerencial("Envie o documento Word (.docx) de até 512 KB.");
 const buf=Buffer.from(await arquivo.arrayBuffer());
 // Verifica diretório central antes de inflar; não abre arquivos aninhados ou entradas gigantes.
 const fim=buf.lastIndexOf(Buffer.from([0x50,0x4b,0x05,0x06]));if(fim<0||fim+22>buf.length)throw new ErroGerencial("Documento inválido.");
 const n=buf.readUInt16LE(fim+10),offset=buf.readUInt32LE(fim+16);let pos=offset,total=0;
 if(n>150||offset>=fim)throw new ErroGerencial("Documento incompatível.");
 for(let i=0;i<n;i++){if(pos+46>fim||buf.readUInt32LE(pos)!==0x02014b50)throw new ErroGerencial("Documento inválido.");total+=buf.readUInt32LE(pos+24);if(total>4*1024*1024)throw new ErroGerencial("Documento descompactado muito grande.");pos+=46+buf.readUInt16LE(pos+28)+buf.readUInt16LE(pos+30)+buf.readUInt16LE(pos+32);}
 const xml=new PizZip(buf).file("word/document.xml")?.asText();if(!xml)throw new ErroGerencial("Não há conteúdo Word.");
 const desc=(v:string)=>v.replace(/&amp;|&lt;|&gt;|&quot;|&apos;/g,x=>({"&amp;":"&","&lt;":"<","&gt;":">","&quot;":'"',"&apos;":"'"}[x]??x));
 const linhas=[...xml.matchAll(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g)].map(p=>[...p[0].matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g)].map(t=>desc(t[1])).join(""));
 const ents=await entidadesDoUsuario(u,true);
 const prev=lerDadosBancarios(linhas).flatMap(r=>{const e=ents.find(x=>x.nome_curto===r.grupo);return e?[{...r,entidade_id:e.id,evidencia_titularidade:"Documento bancário entregue pelo clube; SHA-256 "+createHash("sha256").update(buf).digest("hex")}]:[]});
 if(!prev.length)throw new ErroGerencial("Nenhuma seção de entidade autorizada encontrada.");
 return prev;
}
