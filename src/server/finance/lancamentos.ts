import "server-only";
import { z } from "zod";
import {conferirCaixa} from "./fontes";
import { one, query,transaction } from "../db";
import { idsEntidades } from "../entidades";
import { registrar, type Usuario } from "../auth";

export type FiltroLanc = {
  q?: string | null; tipo?: string | null; situacao?: string | null; categoria?: string | null; centro?: string | null;
  de?: string | null; ate?: string | null; importacao?: string | null; pagina?: number;
};
export const POR_PAGINA = 100;
const uuid = (v?: string | null) => (v && /^[0-9a-f-]{36}$/i.test(v) ? v : null);
const dt = (v?: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);

/** Monta o WHERE com parâmetros (nunca concatena texto do usuário). */
function filtros(f: FiltroLanc) {
  const w: string[] = [];
  const p: unknown[] = [];
  const add = (sql: string, v: unknown) => { p.push(v); w.push(sql.replace("?", `$${p.length}`)); };
  if (f.q?.trim()) add("(l.descricao ILIKE ? OR l.contraparte ILIKE $X OR l.documento ILIKE $X)".replace(/\$X/g, `$${p.length + 1}`), `%${f.q.trim().replace(/[%_\\]/g, (c) => "\\" + c)}%`);
  if (f.tipo === "receita" || f.tipo === "despesa") add("l.tipo = ?", f.tipo);
  if (f.situacao === "atrasado") w.push("l.situacao = 'previsto' AND COALESCE(l.vencimento,l.competencia) < current_date");
  else if (["previsto", "realizado", "cancelado"].includes(f.situacao ?? "")) add("l.situacao = ?", f.situacao);
  if (uuid(f.categoria)) add("l.categoria_id = ?", f.categoria);
  if (uuid(f.centro)) add("l.centro_custo_id = ?", f.centro);
  if (uuid(f.importacao)) add("l.importacao_id = ?", f.importacao);
  if (dt(f.de)) add("l.competencia >= ?", f.de);
  if (dt(f.ate)) add("l.competencia <= ?", f.ate);
  return { where: w.length ? `WHERE ${w.join(" AND ")}` : "", params: p };
}

export type Linha = {
  id: string; tipo: string; descricao: string; categoria: string | null; centro: string | null; conta: string | null;
  contraparte: string | null; documento: string | null; competencia: string; vencimento: string | null; pagamento: string | null;
  valor: number; situacao: string; atrasado: boolean; observacoes: string | null; categoria_id: string | null; centro_custo_id: string | null; conta_id: string | null;
};
const SELECT = `SELECT l.id, l.tipo, l.descricao, k.nome categoria, c.nome centro, ct.nome conta, l.contraparte, l.documento,
  to_char(l.competencia,'YYYY-MM-DD') competencia, to_char(l.vencimento,'YYYY-MM-DD') vencimento, to_char(l.pagamento,'YYYY-MM-DD') pagamento,
  l.valor::float valor, l.situacao, (l.situacao='previsto' AND COALESCE(l.vencimento,l.competencia) < current_date) atrasado, l.observacoes,
  l.categoria_id, l.centro_custo_id, l.conta_id
  FROM lancamentos l LEFT JOIN categorias k ON k.id=l.categoria_id LEFT JOIN centros_custo c ON c.id=l.centro_custo_id LEFT JOIN contas ct ON ct.id=l.conta_id`;

export async function listar(f: FiltroLanc) {
  const { where, params } = filtros(f);
  const pagina = Math.max(1, f.pagina ?? 1);
  const [tot] = await query(
    `SELECT COUNT(*)::int qtd, COALESCE(SUM(valor) FILTER (WHERE tipo='receita' AND situacao<>'cancelado'),0)::float rec,
       COALESCE(SUM(valor) FILTER (WHERE tipo='despesa' AND situacao<>'cancelado'),0)::float desp FROM lancamentos l ${where}`,
    params,
  );
  const linhas = await query<Linha>(
    `${SELECT} ${where} ORDER BY l.competencia DESC, l.criado_em DESC LIMIT ${POR_PAGINA} OFFSET ${(pagina - 1) * POR_PAGINA}`,
    params,
  );
  return { linhas, qtd: Number(tot.qtd), receitas: Number(tot.rec), despesas: Number(tot.desp), pagina };
}

/** Todas as linhas do filtro, para exportar (limite de segurança de 50 mil). */
export async function exportar(f: FiltroLanc) {
  const { where, params } = filtros(f);
  return query<Linha>(`${SELECT} ${where} ORDER BY l.competencia, l.criado_em LIMIT 50000`, params);
}

export async function buscar(id: string) {
  if (!uuid(id)) return null;
  return one<Linha>(`${SELECT} WHERE l.id = $1`, [id]);
}

const dataOpc = z.preprocess((v) => (v === "" || v === undefined ? null : v), z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable());
const uuidOpc = z.preprocess((v) => (v === "" || v === undefined ? null : v), z.string().uuid().nullable());
const txtOpc = (n: number) => z.preprocess((v) => (typeof v === "string" && v.trim() ? v.trim() : null), z.string().max(n).nullable());

export const LancamentoForm = z
  .object({
    tipo: z.enum(["receita", "despesa"]),
    descricao: z.string().trim().min(1, "Informe a descrição").max(300),
    categoria_id: uuidOpc, centro_custo_id: uuidOpc, conta_id: uuidOpc,
    contraparte: txtOpc(200), documento: txtOpc(80), observacoes: txtOpc(500),
    competencia: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a competência"),
    vencimento: dataOpc, pagamento: dataOpc,
    valor: z.preprocess((v) => Number(String(v).replace(/\./g, "").replace(",", ".")), z.number().positive("Valor precisa ser maior que zero").max(999_999_999)),
    situacao: z.enum(["previsto", "realizado", "cancelado"]),
  })
  .refine((d) => d.situacao !== "realizado" || d.pagamento, { message: "Informe a data do pagamento", path: ["pagamento"] });

export async function salvar(u: Usuario, id: string | null, dados: z.infer<typeof LancamentoForm>) {
  if(id){const antigo=await one("SELECT l.origem,EXISTS(SELECT 1 FROM fin_fonte_rateios r WHERE r.lancamento_id=l.id) classificado FROM lancamentos l WHERE l.id=$1",[id]);if(!antigo||antigo.origem||antigo.classificado)throw new Error("Lançamento vinculado: corrija no processo de origem.");}
  if(dados.conta_id){const c=await one<{entidade_id:string|null;finalidade:string|null}>("SELECT entidade_id,finalidade FROM contas WHERE id=$1 AND ativo AND verificada_em IS NOT NULL",[dados.conta_id]);if(!c||!c.entidade_id||!(await idsEntidades(u)).includes(c.entidade_id)||c.finalidade==="fomento")throw new Error("Conta inválida: recursos de fomento exigem título e classificação de fonte.");}

  const d = { ...dados, pagamento: dados.situacao === "realizado" ? dados.pagamento : null };
  const vals = [d.tipo, d.descricao, d.categoria_id, d.centro_custo_id, d.conta_id, d.contraparte, d.documento, d.competencia, d.vencimento, d.pagamento, d.valor, d.situacao, d.observacoes];
  if (id) {
    if (!uuid(id)) throw new Error("Lançamento inválido");
    await query(
      `UPDATE lancamentos SET tipo=$1, descricao=$2, categoria_id=$3, centro_custo_id=$4, conta_id=$5, contraparte=$6, documento=$7,
       competencia=$8, vencimento=$9, pagamento=$10, valor=$11, situacao=$12, observacoes=$13, atualizado_em=now() WHERE id=$14`,
      [...vals, id],
    );
    await registrar(u.id, "lancamento.editado", id);
    return id;
  }
  const r = await one<{ id: string }>(
    `INSERT INTO lancamentos (tipo, descricao, categoria_id, centro_custo_id, conta_id, contraparte, documento, competencia, vencimento, pagamento, valor, situacao, observacoes, criado_por)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING id`,
    [...vals, u.id],
  );
  await registrar(u.id, "lancamento.criado", r!.id);
  return r!.id;
}

async function movimentar(u:Usuario,id:string,pagamento:string|null){
 if(!uuid(id)||pagamento!==null&&!dt(pagamento))throw new Error("Dados inválidos");
 const ents=await idsEntidades(u);
 return transaction(async c=>{
 const l=(await c.query("SELECT l.*,s.entidade_id ent FROM lancamentos l JOIN fin_lancamentos_escopo s ON s.id=l.id WHERE l.id=$1 AND l.origem IS NULL FOR UPDATE OF l",[id])).rows[0];
 if(!l||l.situacao==="cancelado"||pagamento&&l.situacao!=="previsto"||l.ent&&!ents.includes(l.ent))throw new Error("Lançamento indisponível.");
 if((await c.query("SELECT 1 FROM fin_extrato_linhas WHERE lancamento_id=$1",[id])).rowCount)throw new Error("Desfaça primeiro a conciliação.");
 const rs=(await c.query(`SELECT f.id,f.entidade_id,f.status,f.conta_id,r.tipo,k.beneficiario_id,coalesce(k.inicio,f.inicio)::text ini,coalesce(k.fim,f.fim)::text fim
 FROM fin_fonte_rateios r JOIN fin_fontes f ON f.id=r.fonte_id LEFT JOIN fin_rubricas k ON k.id=r.rubrica_id WHERE r.lancamento_id=$1 ORDER BY f.id FOR UPDATE OF f`,[id])).rows;
 for(const r of rs){
 if(r.status!=="ativa"||!ents.includes(r.entidade_id)||r.conta_id!==l.conta_id||r.entidade_id!==l.ent)throw new Error("Fonte ou conta incompatível.");
 if(pagamento){
 if(pagamento<r.ini||pagamento>r.fim&&r.tipo!=="restituicao"||r.beneficiario_id)throw new Error("Vigência ou beneficiário incompatível.");
 if(!(await c.query("SELECT 1 FROM contas WHERE id=$1 AND ativo AND verificada_em IS NOT NULL AND entidade_id=$2",[l.conta_id,l.ent])).rowCount)throw new Error("Conta indisponível.");
 if(r.tipo==="despesa"&&(await c.query("SELECT 1 FROM forn_regras WHERE entidade_id=$1 AND (fonte_id IS NULL OR fonte_id=$2) AND etapa='pagamento' AND contrato IN ('todos','direto') AND ($3::date BETWEEN inicio AND fim OR current_date BETWEEN inicio AND fim)",[l.ent,r.id,pagamento])).rowCount)throw new Error("A política exige um título com beneficiário identificado.");
 }
 }
 if(pagamento)await c.query("UPDATE lancamentos SET situacao='realizado',pagamento=$2,atualizado_em=now() WHERE id=$1",[id,pagamento]);
 else await c.query("UPDATE lancamentos SET situacao='cancelado',atualizado_em=now() WHERE id=$1",[id]);
 for(const r of rs)await conferirCaixa(c,r.id);
 await c.query("INSERT INTO auditoria(usuario_id,acao,alvo,detalhes) VALUES($1,$2,$3,$4)",[u.id,pagamento?"lancamento.baixa":"lancamento.cancelado",id,JSON.stringify({pagamento,valor:l.valor,fontes:rs.map(r=>r.id)})]);
 });
}
export async function darBaixa(u:Usuario,id:string,pagamento:string){return movimentar(u,id,pagamento)}
export async function excluir(u:Usuario,id:string){return movimentar(u,id,null)}

export async function opcoes() {
  const [categorias, centros, contas] = await Promise.all([
    query<{ id: string; nome: string; tipo: string }>("SELECT id, nome, tipo FROM categorias ORDER BY tipo, nome"),
    query<{ id: string; nome: string }>("SELECT id, nome FROM centros_custo ORDER BY nome"),
    query<{ id: string; nome: string }>("SELECT id, nome FROM contas WHERE ativo AND verificada_em IS NOT NULL AND finalidade IS DISTINCT FROM 'fomento' ORDER BY nome"),
  ]);
  return { categorias, centros, contas };
}
