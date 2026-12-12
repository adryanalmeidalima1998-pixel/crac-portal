import "server-only";
import { z } from "zod";
import type { PoolClient } from "pg";
import type { Usuario } from "../auth";
import { query,transaction } from "../db";
import { idsEntidades } from "../entidades";
import { exigirGerencial,ErroGerencial } from "./gerencial";
import { centavos,repartirCentavos,saldoFonte } from "@/lib/finance/fontes";
import { hojeBR } from "@/lib/periodo";
const uuid=z.string().uuid(),data=z.string().regex(/^\d{4}-\d{2}-\d{2}$/),txt=z.string().trim().min(2).max(2000),valor=z.coerce.number().min(0).max(999999999).refine(v=>Math.abs(v*100-Math.round(v*100))<0.00001,"Use centavos.");
export const FonteForm=z.object({entidade_id:uuid,nome:txt,tipo:z.enum(["proprio","patrocinio","venda","bilheteria","socio","fomento","outro"]),inicio:data,fim:data,restricoes:txt,conta_id:uuid,numero:z.string().optional(),orgao:z.string().optional(),fundamento:z.string().optional(),objeto:z.string().optional(),plano_trabalho:z.string().optional(),metas:z.string().optional(),beneficiarios:z.string().optional(),contrapartidas:z.string().optional(),valor_aprovado:valor.optional(),responsavel:z.string().optional(),documento_ref:z.string().optional()});
export const RubricaForm=z.object({fonte_id:uuid,nome:txt,centro_id:uuid,natureza_id:uuid,inicio:data,fim:data,beneficiario_id:uuid.optional().or(z.literal("")).transform(v=>v||null),tipos:z.array(z.enum(["pedido","titulo","lancamento"])).min(1),valor_original:valor,evidencia:txt});
export const RateioForm=z.object({origem:z.enum(["pedido","titulo","lancamento"]),id:uuid,linhas:z.array(z.object({fonte_id:uuid,rubrica_id:uuid.optional().or(z.literal("")).transform(v=>v||null),tipo:z.enum(["despesa","liberacao","rendimento","restituicao"]),valor:valor.positive(),evidencia:txt})).min(1).max(50)});
export const AditivoForm=z.object({fonte_id:uuid,rubrica_de:uuid.optional().or(z.literal("")).transform(v=>v||null),rubrica_para:uuid,valor:valor.positive(),vigencia:data,motivo:txt,evidencia:txt,chave:uuid});
export const DesembolsoForm=z.object({fonte_id:uuid,previsto_em:data,valor:valor.positive(),condicao:txt,referencia:txt});
const aud=(c:PoolClient,u:Usuario,acao:string,id:string,d:object)=>c.query("INSERT INTO auditoria(usuario_id,acao,alvo,detalhes) VALUES($1,$2,$3,$4)",[u.id,acao,id,JSON.stringify(d)]);
async function autor(u:Usuario){if(u.trocar_senha)throw new ErroGerencial("Troque a senha.");exigirGerencial(u,"orcar");return idsEntidades(u);}
async function fonte(c:PoolClient,id:string,ents:string[]){const f=(await c.query("SELECT *,inicio::text ini,fim::text ate FROM fin_fontes WHERE id=$1 AND entidade_id=ANY($2::uuid[]) FOR UPDATE",[id,ents])).rows[0];if(!f)throw new ErroGerencial("Fonte não encontrada.");return f;}
export async function criarFonte(u:Usuario,d:z.infer<typeof FonteForm>){
 const ents=await autor(u);if(!ents.includes(d.entidade_id)||d.fim<d.inicio)throw new ErroGerencial("Entidade ou vigência inválida.");
 if(d.tipo==="fomento"&&["numero","orgao","fundamento","objeto","plano_trabalho","metas","beneficiarios","contrapartidas","responsavel","documento_ref"].some(k=>!String(d[k as keyof typeof d]??"").trim()))throw new ErroGerencial("Preencha instrumento, plano, metas, beneficiários, contrapartidas e documentos.");
 return transaction(async c=>{
 const ct=(await c.query("SELECT entidade_id,finalidade FROM contas WHERE id=$1 FOR SHARE",[d.conta_id])).rows[0];if(!ct||ct.entidade_id!==d.entidade_id||d.tipo==="fomento"&&ct.finalidade!=="fomento")throw new ErroGerencial("Conta incompatível com a fonte.");
 const id=(await c.query("INSERT INTO fin_fontes(entidade_id,nome,tipo,inicio,fim,restricoes,conta_id,criado_por) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id",[d.entidade_id,d.nome,d.tipo,d.inicio,d.fim,d.restricoes,d.conta_id,u.id])).rows[0].id;
 if(d.tipo==="fomento"){if(d.valor_aprovado===undefined)throw new ErroGerencial("Informe orçamento aprovado do instrumento.");await c.query("INSERT INTO fin_instrumentos(fonte_id,numero,orgao,fundamento,objeto,plano_trabalho,metas,beneficiarios,contrapartidas,valor_aprovado,responsavel,documento_ref) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)",[id,d.numero,d.orgao,d.fundamento,d.objeto,d.plano_trabalho,d.metas,d.beneficiarios,d.contrapartidas,d.valor_aprovado,d.responsavel,d.documento_ref]);}
 await aud(c,u,"fonte.criar",id,{tipo:d.tipo});return id;
 });
}
export async function criarRubrica(u:Usuario,d:z.infer<typeof RubricaForm>){const ents=await autor(u);return transaction(async c=>{
 const f=await fonte(c,d.fonte_id,ents);if(f.status!=="rascunho")throw new ErroGerencial("Fonte aprovada: use aditivo; não altere o orçamento original.");
 if(d.inicio<f.ini||d.fim>f.ate||d.fim<d.inicio)throw new ErroGerencial("Rubrica fora da vigência.");
 const ok=(await c.query("SELECT EXISTS(SELECT 1 FROM centros_custo WHERE id=$1 AND ativo AND (entidade_id IS NULL OR entidade_id=$3)) AND EXISTS(SELECT 1 FROM categorias WHERE id=$2 AND ativo AND tipo='despesa') ok",[d.centro_id,d.natureza_id,f.entidade_id])).rows[0].ok;if(!ok)throw new ErroGerencial("Centro ou natureza incompatível.");
 const id=(await c.query("INSERT INTO fin_rubricas(fonte_id,nome,centro_id,natureza_id,inicio,fim,beneficiario_id,tipos,valor_original,evidencia) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id",[f.id,d.nome,d.centro_id,d.natureza_id,d.inicio,d.fim,d.beneficiario_id,d.tipos,d.valor_original,d.evidencia])).rows[0].id;await aud(c,u,"fonte.rubrica",id,{fonte:f.id});return id;
 });}
export async function ativarFonte(u:Usuario,id:string,evidencia:string){const ents=await autor(u);if(evidencia.trim().length<5)throw new ErroGerencial("Informe a evidência da aprovação.");return transaction(async c=>{
 const f=await fonte(c,id,ents);if(f.status!=="rascunho")throw new ErroGerencial("Fonte não está em rascunho.");
 const ct=(await c.query("SELECT ativo,verificada_em,saldo_validado,entidade_id,finalidade FROM contas WHERE id=$1 FOR UPDATE",[f.conta_id])).rows[0];if(!ct?.ativo||!ct.verificada_em||!ct.saldo_validado||ct.entidade_id!==f.entidade_id)throw new ErroGerencial("Conta precisa estar ativa, verificada e com saldo confirmado.");
 const x=(await c.query("SELECT count(*)::int n,COALESCE(sum(valor_original),0)::text total FROM fin_rubricas WHERE fonte_id=$1",[id])).rows[0];
 if(f.tipo==="fomento"){const i=(await c.query("SELECT valor_aprovado FROM fin_instrumentos WHERE fonte_id=$1",[id])).rows[0];if(!i||!x.n||centavos(i.valor_aprovado)!==centavos(x.total)||ct.finalidade!=="fomento")throw new ErroGerencial("O orçamento das rubricas deve igualar o instrumento e a conta deve ser específica.");
 if((await c.query("SELECT 1 FROM fin_fontes WHERE conta_id=$1 AND status='ativa' AND id<>$2",[f.conta_id,id])).rowCount)throw new ErroGerencial("Conta de fomento já reservada.");
 }else if((await c.query("SELECT 1 FROM fin_fontes WHERE conta_id=$1 AND tipo='fomento' AND status='ativa' AND id<>$2",[f.conta_id,id])).rowCount)throw new ErroGerencial("Conta reservada a fomento.");
 await c.query("UPDATE fin_fontes SET status='ativa',evidencia=$2,aprovado_por=$3,aprovado_em=now() WHERE id=$1",[id,evidencia,u.id]);await aud(c,u,"fonte.ativar",id,{aprovada:true});
 });}
export async function cadastrarDesembolso(u:Usuario,d:z.infer<typeof DesembolsoForm>){const ents=await autor(u);return transaction(async c=>{
 const f=await fonte(c,d.fonte_id,ents);if(f.status==="encerrada"||d.previsto_em<f.ini||d.previsto_em>f.ate)throw new ErroGerencial("Desembolso fora da vigência.");
 await c.query("INSERT INTO fin_desembolsos(fonte_id,previsto_em,valor,condicao,referencia) VALUES($1,$2,$3,$4,$5)",[f.id,d.previsto_em,d.valor,d.condicao,d.referencia]);await aud(c,u,"fonte.desembolso",f.id,{referencia:d.referencia});
 });}
const raizCol={pedido:"pedido_id",titulo:"titulo_id",lancamento:"lancamento_id"} as const;
type Origem=keyof typeof raizCol;
async function raiz(c:PoolClient,origem:Origem,id:string){
 if(origem==="pedido")return (await c.query("SELECT id,entidade_id,total::text valor,data_pedido::text data,fornecedor_id parceiro,status,'despesa' tipo FROM cmp_pedidos WHERE id=$1 FOR UPDATE",[id])).rows[0];
 if(origem==="titulo")return (await c.query("SELECT id,entidade_id,valor_total::text valor,competencia::text data,parceiro_id parceiro,centro_custo_id centro,natureza_id natureza,CASE WHEN cancelado_em IS NOT NULL THEN 'cancelado' ELSE 'aberto' END status,CASE WHEN tipo='pagar' THEN 'despesa' ELSE 'receita' END tipo,origem_tipo FROM fin_titulos WHERE id=$1 FOR UPDATE",[id])).rows[0];
 return (await c.query("SELECT l.id,s.entidade_id,l.valor::text valor,l.competencia::text data,l.centro_custo_id centro,l.categoria_id natureza,l.situacao status,l.tipo,l.origem,l.conta_id,l.pagamento::text pagamento FROM lancamentos l JOIN fin_lancamentos_escopo s ON s.id=l.id WHERE l.id=$1 FOR UPDATE OF l",[id])).rows[0];
}
async function orcadoRubrica(c:PoolClient,id:string,ate=hojeBR().iso){return centavos((await c.query("SELECT r.valor_original+COALESCE((SELECT sum(a.valor) FROM fin_rubrica_aditivos a WHERE a.rubrica_para=r.id AND a.vigencia<=$2::date),0)-COALESCE((SELECT sum(a.valor) FROM fin_rubrica_aditivos a WHERE a.rubrica_de=r.id AND a.vigencia<=$2::date),0) valor FROM fin_rubricas r WHERE id=$1",[id,ate])).rows[0].valor)}
async function usadoRubrica(c:PoolClient,id:string,ignorar?:string){return centavos((await c.query(`SELECT COALESCE(sum(r.valor),0) valor FROM fin_fonte_rateios r LEFT JOIN cmp_pedidos p ON p.id=r.pedido_id LEFT JOIN fin_titulos t ON t.id=r.titulo_id LEFT JOIN lancamentos l ON l.id=r.lancamento_id WHERE r.rubrica_id=$1 AND ($2::uuid IS NULL OR r.id<>$2) AND ((p.id IS NOT NULL AND p.status NOT IN ('cancelado','recusado')) OR (t.id IS NOT NULL AND t.cancelado_em IS NULL) OR (l.id IS NOT NULL AND l.situacao<>'cancelado'))`,[id,ignorar??null])).rows[0].valor)}
export async function classificarOrigem(u:Usuario,d:z.infer<typeof RateioForm>){const ents=await autor(u);return transaction(async c=>{
 const o=await raiz(c,d.origem,d.id);if(!o||!ents.includes(o.entidade_id))throw new ErroGerencial("Origem fora do acesso ou sem entidade confirmada.");
 if(o.status==="cancelado"||o.status==="recusado"||o.origem_tipo==="documento_fiscal"||o.origem)throw new ErroGerencial("Classifique a origem primária, não a nota/baixa derivada ou operação cancelada.");
 if(d.origem==="pedido"&&!["rascunho","devolvido","aguardando_aprovacao"].includes(o.status))throw new ErroGerencial("Classifique o pedido antes de aprová-lo.");
 if(d.origem==="titulo"&&(await c.query("SELECT 1 FROM fin_baixas b JOIN fin_parcelas p ON p.id=b.parcela_id WHERE p.titulo_id=$1",[d.id])).rowCount)throw new ErroGerencial("Título com baixa: não reclassificar sem saneamento.");
 if(new Set(d.linhas.map(x=>x.tipo)).size!==1)throw new ErroGerencial("Use um tipo de operação por origem.");
 if(d.linhas.reduce((a,x)=>a+centavos(x.valor),0)!==centavos(o.valor))throw new ErroGerencial("O rateio deve totalizar exatamente o valor da origem.");
 if((await c.query("SELECT 1 FROM fin_fonte_rateios WHERE "+raizCol[d.origem]+"=$1",[d.id])).rowCount)throw new ErroGerencial("Origem já classificada; correção exige cancelamento ou revisão formal.");
 const fs=new Map();for(const id of [...new Set(d.linhas.map(x=>x.fonte_id))].sort())fs.set(id,await fonte(c,id,ents));
 const centros=d.origem==="pedido"?(await c.query("SELECT r.centro_custo_id centro,SUM(r.valor)::text valor FROM cmp_pedido_rateios r JOIN cmp_pedido_itens i ON i.id=r.pedido_item_id WHERE i.pedido_id=$1 GROUP BY 1",[d.id])).rows:[{centro:o.centro,valor:o.valor}];
 const somaCentro=new Map<string,number>();const somaRub=new Map<string,number>();
 for(const l of d.linhas){const f=fs.get(l.fonte_id);if(f.status!=="ativa"||f.entidade_id!==o.entidade_id||(l.tipo!=="restituicao"&&o.data.slice(0,10)>f.ate)||o.data.slice(0,10)<f.ini)throw new ErroGerencial("Fonte incompatível, fora da vigência ou não aprovada.");
 if(d.origem==="pedido"&&l.tipo!=="despesa")throw new ErroGerencial("Pedido é despesa da rubrica.");
 if((o.tipo==="receita")!==["liberacao","rendimento"].includes(l.tipo))throw new ErroGerencial("Tipo de origem incompatível.");
 if(d.origem==="lancamento"&&o.conta_id!==f.conta_id)throw new ErroGerencial("A origem usa outra conta.");
 if(l.tipo==="despesa"){const r=(await c.query("SELECT *,inicio::text ini,fim::text ate FROM fin_rubricas WHERE id=$1 AND fonte_id=$2 FOR UPDATE",[l.rubrica_id,l.fonte_id])).rows[0];
 if(!r||!r.tipos.includes(d.origem)||o.data<r.ini||o.data>r.ate||r.beneficiario_id&&r.beneficiario_id!==o.parceiro||o.natureza&&r.natureza_id!==o.natureza||!centros.some(x=>x.centro===r.centro_id))throw new ErroGerencial("Rubrica incompatível com centro, natureza, beneficiário, vigência ou tipo.");
 if(d.origem==="pedido"){const nat=(await c.query("SELECT natureza_padrao_id FROM cmp_parametros WHERE id=true")).rows[0]?.natureza_padrao_id;if(!nat||nat!==r.natureza_id)throw new ErroGerencial("Natureza de compra incompatível com a rubrica.");}
 somaCentro.set(r.centro_id,(somaCentro.get(r.centro_id)??0)+centavos(l.valor));somaRub.set(r.id,(somaRub.get(r.id)??0)+centavos(l.valor));
 }else if(l.rubrica_id)throw new ErroGerencial("Este tipo não usa rubrica de despesa.");
 }
 if(d.linhas.every(x=>x.tipo==="despesa")&&centros.some(x=>somaCentro.get(x.centro)!==centavos(x.valor)))throw new ErroGerencial("Rateios de centro não fecham com a origem.");
 for(const [id,v] of somaRub)if(await usadoRubrica(c,id)+v>await orcadoRubrica(c,id,o.data))throw new ErroGerencial("Orçamento da rubrica insuficiente.");
 for(const l of d.linhas)await c.query("INSERT INTO fin_fonte_rateios(fonte_id,rubrica_id,"+raizCol[d.origem]+",tipo,valor,evidencia,criado_por) VALUES($1,$2,$3,$4,$5,$6,$7)",[l.fonte_id,l.rubrica_id,d.id,l.tipo,l.valor,l.evidencia,u.id]);
 await aud(c,u,"fonte.classificar",d.id,{origem:d.origem,linhas:d.linhas.length});
 });}
export async function aprovarAditivo(u:Usuario,d:z.infer<typeof AditivoForm>){const ents=await autor(u);return transaction(async c=>{
 const f=await fonte(c,d.fonte_id,ents);if(f.status!=="ativa"||d.vigencia<f.ini||d.vigencia>f.ate)throw new ErroGerencial("Fonte ou vigência inválida.");
 if((await c.query("SELECT 1 FROM fin_rubrica_aditivos WHERE chave=$1 AND fonte_id=$2",[d.chave,f.id])).rowCount)return;
 const ids=[d.rubrica_para,...(d.rubrica_de?[d.rubrica_de]:[])];const rr=await c.query("SELECT id FROM fin_rubricas WHERE fonte_id=$1 AND id=ANY($2::uuid[]) ORDER BY id FOR UPDATE",[f.id,ids]);
 if(rr.rowCount!==ids.length||d.rubrica_de===d.rubrica_para)throw new ErroGerencial("Rubricas não pertencem à mesma fonte.");
 if(d.rubrica_de&&await orcadoRubrica(c,d.rubrica_de,d.vigencia)-await usadoRubrica(c,d.rubrica_de)<centavos(d.valor))throw new ErroGerencial("Remanejamento compromete saldo reservado.");
 await c.query("INSERT INTO fin_rubrica_aditivos(fonte_id,rubrica_de,rubrica_para,valor,vigencia,motivo,evidencia,aprovado_por,chave) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)",[f.id,d.rubrica_de,d.rubrica_para,d.valor,d.vigencia,d.motivo,d.evidencia,u.id,d.chave]);await aud(c,u,"fonte.aditivo",f.id,{valor:d.valor});
 });}
/** Retorna rateios de raiz do título, inclusive nota de pedido já recebido. */
export async function rateiosTitulo(c:PoolClient,id:string){return (await c.query(`SELECT r.id,r.fonte_id,r.rubrica_id,r.tipo,r.valor::text valor,f.conta_id,f.status,f.inicio::text inicio,f.fim::text fim,
 COALESCE((SELECT sum(x.valor) FROM fin_fonte_baixas x JOIN fin_baixas b ON b.id=x.baixa_id WHERE x.rateio_id=r.id AND b.estornada_em IS NULL),0)::text pago
 FROM fin_fonte_rateios r JOIN fin_fontes f ON f.id=r.fonte_id JOIN fin_titulos t ON t.id=$1 WHERE r.titulo_id=t.id OR r.pedido_id IN(SELECT rec.pedido_id FROM cmp_recebimentos rec WHERE t.origem_tipo='documento_fiscal' AND rec.documento_fiscal_id::text=t.origem_id AND rec.status='confirmado') ORDER BY r.id`,[id])).rows;}
export async function prepararBaixaFonte(c:PoolClient,id:string,conta:string|null,dataBaixa:string,valor:number,ajustes:boolean){
 const pre=await rateiosTitulo(c,id);if(!pre.length){if(conta&&(await c.query("SELECT 1 FROM contas WHERE id=$1 AND finalidade='fomento'",[conta])).rowCount)throw new ErroGerencial("Conta de fomento exige rateio autorizado.");return [];}
 if(!conta||ajustes)throw new ErroGerencial("Pagamento vinculado exige conta e valores sem ajustes; retenções/juros precisam de política aprovada.");
 // Serializa por fonte, inclusive quando duas parcelas/pedidos competem pelo mesmo dinheiro.
 for(const f of [...new Set(pre.map(x=>x.fonte_id))].sort())await c.query("SELECT 1 FROM fin_fontes WHERE id=$1 FOR UPDATE",[f]);
 const rs=await rateiosTitulo(c,id);const elegiveis=rs.filter(r=>r.conta_id===conta&&r.status==="ativa"&&dataBaixa>=r.inicio&&(dataBaixa<=r.fim||r.tipo==="restituicao"));
 const rateio=repartirCentavos(centavos(valor),elegiveis.map(r=>({id:r.id,restante:Math.max(0,centavos(r.valor)-centavos(r.pago))}))).filter(x=>x.valor>0);
 for(const f of [...new Set(elegiveis.map(x=>x.fonte_id))]){
 const ids=elegiveis.filter(x=>x.fonte_id===f&&["despesa","restituicao"].includes(x.tipo)).map(x=>x.id);const saida=rateio.filter(x=>ids.includes(x.id)).reduce((a,x)=>a+x.valor,0);
 if(saida>0){const saldo=await caixaFonte(c,f);if(saldo===null||saida>saldo)throw new ErroGerencial("Fonte sem disponibilidade de caixa vinculada suficiente.");}
 }
 return rateio;
}
async function caixaFonte(c:PoolClient,id:string){const x=(await c.query(`SELECT COALESCE(sum(CASE WHEN r.tipo IN ('liberacao','rendimento') THEN v.valor ELSE -v.valor END),0)::text saldo FROM fin_fonte_rateios r JOIN (
 SELECT x.rateio_id,x.valor FROM fin_fonte_baixas x JOIN fin_baixas b ON b.id=x.baixa_id WHERE b.estornada_em IS NULL
 UNION ALL SELECT r.id,r.valor FROM fin_fonte_rateios r JOIN lancamentos l ON l.id=r.lancamento_id WHERE l.situacao='realizado'
 ) v ON v.rateio_id=r.id WHERE r.fonte_id=$1`,[id])).rows[0];return centavos(x.saldo);}
export async function verificarPedidoFonte(c:PoolClient,id:string){
 const r=(await c.query("SELECT p.total::text total,COALESCE(sum(r.valor),0)::text rateado,count(r.id)::int n FROM cmp_pedidos p LEFT JOIN fin_fonte_rateios r ON r.pedido_id=p.id WHERE p.id=$1 GROUP BY p.id",[id])).rows[0];if(!r?.n)return;
 if(centavos(r.total)!==centavos(r.rateado))throw new ErroGerencial("O pedido foi alterado depois do rateio.");
 const centros=(await c.query("SELECT i.pedido_id,r.centro_custo_id centro,sum(r.valor)::text valor FROM cmp_pedido_rateios r JOIN cmp_pedido_itens i ON i.id=r.pedido_item_id WHERE i.pedido_id=$1 GROUP BY 1,2",[id])).rows;
 const aloc=(await c.query("SELECT k.centro_id centro,sum(r.valor)::text valor FROM fin_fonte_rateios r JOIN fin_rubricas k ON k.id=r.rubrica_id WHERE r.pedido_id=$1 GROUP BY 1",[id])).rows;
 if(centros.length!==aloc.length||centros.some(x=>!aloc.some(y=>y.centro===x.centro&&centavos(y.valor)===centavos(x.valor))))throw new ErroGerencial("Rateios de centro mudaram após classificação.");
 const invalida=(await c.query("SELECT 1 FROM fin_fonte_rateios r JOIN fin_fontes f ON f.id=r.fonte_id JOIN fin_rubricas k ON k.id=r.rubrica_id JOIN cmp_pedidos p ON p.id=r.pedido_id WHERE r.pedido_id=$1 AND (f.status<>'ativa' OR f.entidade_id<>p.entidade_id OR p.data_pedido NOT BETWEEN k.inicio AND k.fim OR (k.beneficiario_id IS NOT NULL AND k.beneficiario_id<>p.fornecedor_id))",[id])).rowCount;if(invalida)throw new ErroGerencial("Política de fonte não permite aprovação.");
}
export async function painelFontes(u:Usuario){
 exigirGerencial(u,"ver");const ents=await idsEntidades(u);
 const [fs,rs,origens,rateios,baixas,cronograma,aditivos,extratos]=await Promise.all([
 query<any>("SELECT f.*,f.inicio::text inicio_texto,f.fim::text fim_texto,e.nome_curto entidade,c.nome conta,i.numero,i.orgao,i.objeto,i.valor_aprovado::text instrumento_valor FROM fin_fontes f JOIN entidades e ON e.id=f.entidade_id JOIN contas c ON c.id=f.conta_id LEFT JOIN fin_instrumentos i ON i.fonte_id=f.id WHERE f.entidade_id=ANY($1::uuid[]) ORDER BY f.nome",[ents]),
 query<any>(`SELECT r.*,r.valor_original::text original,r.inicio::text ini,r.fim::text ate,c.nome centro,k.nome natureza,(r.valor_original+COALESCE((SELECT sum(a.valor) FROM fin_rubrica_aditivos a WHERE a.rubrica_para=r.id AND a.vigencia<=current_date),0)-COALESCE((SELECT sum(a.valor) FROM fin_rubrica_aditivos a WHERE a.rubrica_de=r.id AND a.vigencia<=current_date),0))::text atualizado FROM fin_rubricas r JOIN fin_fontes f ON f.id=r.fonte_id JOIN centros_custo c ON c.id=r.centro_id JOIN categorias k ON k.id=r.natureza_id WHERE f.entidade_id=ANY($1::uuid[])`,[ents]),
 query<any>(`SELECT 'pedido' origem,p.id,p.numero descricao,p.entidade_id,p.total::text valor,p.status FROM cmp_pedidos p WHERE p.entidade_id=ANY($1::uuid[]) AND p.status NOT IN ('cancelado','recusado')
 UNION ALL SELECT 'titulo',t.id,t.numero,t.entidade_id,t.valor_total::text,'aberto' FROM fin_titulos t WHERE t.entidade_id=ANY($1::uuid[]) AND t.cancelado_em IS NULL AND t.origem_tipo<>'documento_fiscal'
 UNION ALL SELECT 'lancamento',l.id,l.descricao,s.entidade_id,l.valor::text,l.situacao FROM lancamentos l JOIN fin_lancamentos_escopo s ON s.id=l.id WHERE s.entidade_id=ANY($1::uuid[]) AND l.origem IS NULL AND l.situacao<>'cancelado'`,[ents]),
 query<any>(`SELECT r.*,r.valor::text alocado,COALESCE(p.status,t.cancelado_em::text,l.situacao) estado,
 CASE WHEN p.id IS NOT NULL THEN p.status IN ('aprovado','enviado') WHEN t.id IS NOT NULL THEN t.cancelado_em IS NULL ELSE l.situacao='previsto' END compromisso,
 CASE WHEN l.situacao='realizado' THEN r.valor ELSE 0 END::text realizado_lanc,
 CASE WHEN l.situacao='realizado' AND EXISTS(SELECT 1 FROM fin_extrato_linhas x WHERE x.lancamento_id=l.id AND x.situacao='conciliado') THEN r.valor ELSE 0 END::text conciliado_lanc,
 CASE WHEN p.id IS NOT NULL THEN p.total WHEN t.id IS NOT NULL THEN t.valor_total ELSE l.valor END::text total_origem
 FROM fin_fonte_rateios r JOIN fin_fontes f ON f.id=r.fonte_id LEFT JOIN cmp_pedidos p ON p.id=r.pedido_id LEFT JOIN fin_titulos t ON t.id=r.titulo_id LEFT JOIN lancamentos l ON l.id=r.lancamento_id WHERE f.entidade_id=ANY($1::uuid[])`,[ents]),
 query<any>(`SELECT x.rateio_id,sum(x.valor)::text valor,sum(x.valor) FILTER(WHERE ex.situacao='conciliado')::text conciliado FROM fin_fonte_baixas x JOIN fin_baixas b ON b.id=x.baixa_id JOIN fin_fonte_rateios r ON r.id=x.rateio_id JOIN fin_fontes f ON f.id=r.fonte_id LEFT JOIN fin_extrato_linhas ex ON ex.lancamento_id=b.lancamento_id WHERE f.entidade_id=ANY($1::uuid[]) AND b.estornada_em IS NULL GROUP BY x.rateio_id`,[ents]),
 query<any>("SELECT d.*,d.previsto_em::text data FROM fin_desembolsos d JOIN fin_fontes f ON f.id=d.fonte_id WHERE f.entidade_id=ANY($1::uuid[]) ORDER BY d.previsto_em",[ents]),
 query<any>("SELECT a.*,a.vigencia::text data,r.nome destino FROM fin_rubrica_aditivos a JOIN fin_fontes f ON f.id=a.fonte_id JOIN fin_rubricas r ON r.id=a.rubrica_para WHERE f.entidade_id=ANY($1::uuid[]) ORDER BY a.criado_em DESC",[ents]),
 query<any>(`SELECT f.id fonte_id,c.saldo_inicial::text inicial,c.data_saldo_inicial::text data_inicial,c.saldo_validado,
 COUNT(x.id)::int linhas,COUNT(x.id) FILTER(WHERE x.situacao<>'conciliado')::int pendentes,
 SUM(x.valor)::text movimento,MAX(x.data)::text ultima
 FROM fin_fontes f JOIN contas c ON c.id=f.conta_id LEFT JOIN fin_extrato_linhas x ON x.conta_id=c.id AND x.data>=c.data_saldo_inicial
 WHERE f.entidade_id=ANY($1::uuid[]) AND f.tipo='fomento' GROUP BY f.id,c.id`,[ents])
 ]);
 const bm=new Map(baixas.map(x=>[x.rateio_id,x]));const linhas=rateios.map(r=>{const baixa=bm.get(r.id),real=centavos(baixa?.valor??0)+centavos(r.realizado_lanc??0);return {...r,real,reservado:!r.compromisso&&["rascunho","devolvido","aguardando_aprovacao"].includes(r.estado)?centavos(r.alocado):0,comp:r.compromisso?Math.max(0,centavos(r.alocado)-real):0,conciliado:centavos(baixa?.conciliado??0)+centavos(r.conciliado_lanc??0)}});
 return {fontes:fs.map(f=>{const l=linhas.filter(r=>r.fonte_id===f.id);const soma=(tipo:string)=>l.filter(r=>r.tipo===tipo).reduce((a,r)=>a+r.real,0);const liberado=soma("liberacao"),rendimentos=soma("rendimento"),realizado=soma("despesa"),restituicoes=soma("restituicao");const extrato=extratos.find(x=>x.fonte_id===f.id);const saldoExtrato=extrato?.saldo_validado&&extrato.linhas>0&&extrato.pendentes===0?centavos(extrato.inicial)+centavos(extrato.movimento):null;return {...f,saldoExtrato,extratoUltima:extrato?.ultima??null,extratoPendentes:extrato?.pendentes??null,liberado,rendimentos,realizado,restituicoes,saldo:saldoFonte(liberado,rendimentos,realizado,restituicoes),comprometido:l.filter(r=>r.tipo==="despesa").reduce((a,r)=>a+r.comp,0),conciliado:l.reduce((a,r)=>a+(["liberacao","rendimento"].includes(r.tipo)?r.conciliado:-r.conciliado),0),previsto:cronograma.filter(x=>x.fonte_id===f.id).reduce((a,x)=>a+centavos(x.valor),0)};}),rubricas:rs.map(r=>({...r,realizado:linhas.filter(x=>x.rubrica_id===r.id).reduce((a,x)=>a+x.real,0),reservado:linhas.filter(x=>x.rubrica_id===r.id).reduce((a,x)=>a+x.reservado,0),comprometido:linhas.filter(x=>x.rubrica_id===r.id).reduce((a,x)=>a+x.comp,0)})),origens:origens.filter(o=>!rateios.some(r=>r.pedido_id===o.id||r.titulo_id===o.id||r.lancamento_id===o.id)),rateios:linhas,cronograma,aditivos};
}

export async function encerrarFonte(u:Usuario,id:string,evidencia:string){const ents=await autor(u);if(evidencia.trim().length<5)throw new ErroGerencial("Informe evidência do encerramento.");return transaction(async c=>{
 const f=await fonte(c,id,ents);if(f.status!=="ativa")throw new ErroGerencial("Fonte não ativa.");
 const aberto=(await c.query(`SELECT 1 FROM fin_fonte_rateios r LEFT JOIN cmp_pedidos p ON p.id=r.pedido_id LEFT JOIN fin_titulos t ON t.id=r.titulo_id LEFT JOIN lancamentos l ON l.id=r.lancamento_id
 WHERE r.fonte_id=$1 AND ((p.id IS NOT NULL AND p.status NOT IN ('cancelado','recusado') AND (p.status_recebimento<>'recebido' OR r.valor>COALESCE((SELECT sum(x.valor) FROM fin_fonte_baixas x JOIN fin_baixas b ON b.id=x.baixa_id WHERE x.rateio_id=r.id AND b.estornada_em IS NULL),0))) OR(t.id IS NOT NULL AND t.cancelado_em IS NULL AND r.valor>COALESCE((SELECT sum(x.valor) FROM fin_fonte_baixas x JOIN fin_baixas b ON b.id=x.baixa_id WHERE x.rateio_id=r.id AND b.estornada_em IS NULL),0)) OR l.situacao='previsto') LIMIT 1`,[id])).rowCount;
 if(aberto)throw new ErroGerencial("Existem reservas ou compromissos em aberto.");
 if(f.tipo==="fomento"){
  if(await caixaFonte(c,id)!==0)throw new ErroGerencial("Registre devolução ou destinação autorizada do saldo, não force despesas.");
  const x=(await c.query("SELECT count(x.id)::int n,count(x.id) FILTER(WHERE x.situacao<>'conciliado')::int pend,(c.saldo_inicial+COALESCE(sum(x.valor),0))::text saldo FROM contas c LEFT JOIN fin_extrato_linhas x ON x.conta_id=c.id AND x.data>=c.data_saldo_inicial WHERE c.id=$1 AND c.saldo_validado GROUP BY c.id",[f.conta_id])).rows[0];if(!x||!x.n||x.pend||centavos(x.saldo)!==0)throw new ErroGerencial("Encerramento exige extrato conciliado e saldo conferido.");
 }
 await c.query("UPDATE fin_fontes SET status='encerrada' WHERE id=$1",[id]);await aud(c,u,"fonte.encerrar",id,{evidencia});
 });}
