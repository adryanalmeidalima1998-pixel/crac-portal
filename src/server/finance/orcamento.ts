import "server-only";
import {cifrar} from "../fiscal/arquivos"
import {abrir,sha} from "../governanca/base"
import { createHash } from "node:crypto";
import { z } from "zod";
import { one, query, transaction } from "../db";
import type { Usuario } from "../auth";
import { idsEntidades } from "../entidades";
import { exigirGerencial, ErroGerencial } from "./gerencial";
import { lerCsvExtrato, lerOfx, sugerirConciliacao, type LinhaExtrato } from "@/lib/finance/gerencial";

const uuid = z.string().uuid("Escolha um item da lista.");
const mes = z.string().regex(/^\d{4}-\d{2}(-\d{2})?$/, "Mês inválido.").transform((s) => `${s.slice(0, 7)}-01`);
const dinheiro = z.coerce.number({ message: "Valor inválido." }).min(0, "O valor não pode ser negativo.").max(99_999_999, "Valor alto demais.");

export const LinhaOrcada = z.object({
  entidade_id: uuid, centro_custo_id: uuid, natureza_id: uuid, de: mes, ate: mes, valor: dinheiro,
  observacao: z.string().trim().max(300).optional().transform((s) => s || null),
});

const auditar = (c: { query: (s: string, p: unknown[]) => Promise<unknown> }, u: Usuario, acao: string, alvo: string, detalhes: object) =>
  c.query("INSERT INTO auditoria (usuario_id, acao, alvo, detalhes) VALUES ($1, $2, $3, $4)", [u.id, acao, alvo, JSON.stringify({ origem: "portal", ...detalhes })]);

/**
 * Grava o mesmo valor mensal para cada mês do intervalo (de..ate), por entidade, centro de custo e natureza.
 * Valor 0 remove o orçado do mês. Cada mudança fica no histórico com o valor anterior.
 */
export async function orcar(u: Usuario, entrada: z.input<typeof LinhaOrcada>) {
  exigirGerencial(u, "orcar");
  const d = LinhaOrcada.parse(entrada);
  if(!(await idsEntidades(u)).includes(d.entidade_id))throw new ErroGerencial("Entidade fora do acesso.");
  if (d.ate < d.de) throw new ErroGerencial("O mês final vem antes do inicial.");
  const meses: string[] = [];
  for (let x = new Date(`${d.de}T12:00:00Z`); x.toISOString().slice(0, 10) <= d.ate; x.setUTCMonth(x.getUTCMonth() + 1)) meses.push(x.toISOString().slice(0, 7) + "-01");
  if (meses.length > 36) throw new ErroGerencial("Lance no máximo 36 meses por vez.");
  const [cc] = await query<{ entidade_id: string | null }>("SELECT entidade_id FROM centros_custo WHERE id = $1 AND ativo", [d.centro_custo_id]);
  if (!cc) throw new ErroGerencial("Centro de custo inativo ou inexistente.");
  if (cc.entidade_id && cc.entidade_id !== d.entidade_id) throw new ErroGerencial("Esse centro de custo é de outra entidade.");
  const [nat] = await query<{ tipo: string }>("SELECT tipo FROM categorias WHERE id = $1 AND ativo", [d.natureza_id]);
  if (!nat) throw new ErroGerencial("Natureza inativa ou inexistente.");
  if (nat.tipo !== "despesa") throw new ErroGerencial("O orçamento por centro de custo é de despesas: escolha uma natureza de despesa.");
  return transaction(async (c) => {
    let alterados = 0;
    for (const m of meses) {
      const ant = (await c.query("SELECT valor::float v FROM fin_orcamento WHERE entidade_id = $1 AND centro_custo_id = $2 AND natureza_id = $3 AND competencia = $4 FOR UPDATE",
        [d.entidade_id, d.centro_custo_id, d.natureza_id, m])).rows[0]?.v as number | undefined;
      if ((ant ?? 0) === d.valor && (ant !== undefined || d.valor === 0)) continue;
      if (d.valor === 0) await c.query("DELETE FROM fin_orcamento WHERE entidade_id = $1 AND centro_custo_id = $2 AND natureza_id = $3 AND competencia = $4", [d.entidade_id, d.centro_custo_id, d.natureza_id, m]);
      else await c.query(
        `INSERT INTO fin_orcamento (entidade_id, centro_custo_id, natureza_id, competencia, valor, observacao, atualizado_por) VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (entidade_id, centro_custo_id, natureza_id, competencia) DO UPDATE SET valor = EXCLUDED.valor, observacao = COALESCE(EXCLUDED.observacao, fin_orcamento.observacao), atualizado_por = EXCLUDED.atualizado_por, atualizado_em = now()`,
        [d.entidade_id, d.centro_custo_id, d.natureza_id, m, d.valor, d.observacao, u.id]);
      await c.query(`INSERT INTO fin_orcamento_historico (entidade_id, centro_custo_id, natureza_id, competencia, valor_anterior, valor_novo, motivo, usuario_id) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [d.entidade_id, d.centro_custo_id, d.natureza_id, m, ant ?? null, d.valor || null, d.observacao, u.id]);
      alterados++;
    }
    await auditar(c, u, "orcamento.lancar", d.centro_custo_id, { natureza: d.natureza_id, de: d.de, ate: d.ate, valor: d.valor, meses: alterados });
    return { alterados };
  });
}

export async function temOrcamento(u: Usuario, de: string, ate: string) {
  exigirGerencial(u, "ver");
  const [r] = await query<{ existe: boolean }>("SELECT EXISTS(SELECT 1 FROM fin_orcamento WHERE competencia BETWEEN $1 AND $2 AND valor > 0) existe", [de, ate]);
  return r.existe;
}

export async function historicoOrcamento(u: Usuario, f: { de: string; ate: string }, limite = 30) {
  exigirGerencial(u, "ver");
  return query<{ competencia: string; centro: string; natureza: string; valor_anterior: number | null; valor_novo: number | null; usuario: string | null; criado_em: string; motivo: string | null }>(
    `SELECT h.competencia::text competencia, COALESCE(cc.codigo || ' · ', '') || cc.nome centro, n.nome natureza, h.valor_anterior::float valor_anterior, h.valor_novo::float valor_novo,
            us.nome usuario, to_char(h.criado_em AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI') criado_em, h.motivo
     FROM fin_orcamento_historico h JOIN centros_custo cc ON cc.id = h.centro_custo_id JOIN categorias n ON n.id = h.natureza_id LEFT JOIN usuarios us ON us.id = h.usuario_id
     WHERE h.competencia BETWEEN date_trunc('month', $1::date)::date AND $2::date AND h.entidade_id=ANY($4::uuid[])
     ORDER BY h.id DESC LIMIT $3`, [f.de, f.ate, limite,await idsEntidades(u)]);
}

// ---------------------------------------------------------------- folha e custos

export async function mapaFolha() {
  return query<{ grupo: string; entidade_id: string; centro_custo_id: string; natureza_id: string }>("SELECT grupo, entidade_id, centro_custo_id, natureza_id FROM fin_folha_mapa ORDER BY grupo");
}
export async function mapearGrupoFolha(u: Usuario, e: { grupo: string; entidade_id: string; centro_custo_id: string; natureza_id: string }) {
  exigirGerencial(u, "orcar");
  const d = z.object({ grupo: z.string().trim().min(2).max(80), entidade_id: uuid, centro_custo_id: uuid, natureza_id: uuid }).parse(e);
  await transaction(async (c) => {
    await c.query(`INSERT INTO fin_folha_mapa (grupo, entidade_id, centro_custo_id, natureza_id, atualizado_por) VALUES ($1, $2, $3, $4, $5)
      ON CONFLICT (grupo) DO UPDATE SET entidade_id = EXCLUDED.entidade_id, centro_custo_id = EXCLUDED.centro_custo_id, natureza_id = EXCLUDED.natureza_id, atualizado_por = EXCLUDED.atualizado_por, atualizado_em = now()`,
      [d.grupo, d.entidade_id, d.centro_custo_id, d.natureza_id, u.id]);
    await auditar(c, u, "folha.mapear", d.grupo, { centro: d.centro_custo_id, natureza: d.natureza_id });
  });
}

/**
 * Custo de pessoal agregado por mês e grupo (sem nomes nem valores individuais), com o centro de custo do mapa.
 * Serve ao painel executivo; o detalhe por pessoa continua em Folha e custos, com acesso restrito.
 */
export async function custoPessoalAgregado(de: string, ate: string) {
  return query<{ competencia: string; grupo: string; pessoas: number; custo: number; centro_custo_id: string | null }>(
    `SELECT m.competencia::text competencia, i.grupo, COUNT(*)::int pessoas,
            SUM(COALESCE(i.remuneracao, 0) - COALESCE(i.desconto, 0))::float custo, fm.centro_custo_id
     FROM folha_itens i JOIN folha_meses m ON m.id = i.mes_id LEFT JOIN fin_folha_mapa fm ON fm.grupo = i.grupo
     WHERE NOT i.fora_do_total AND m.competencia BETWEEN date_trunc('month', $1::date) AND $2::date
     GROUP BY 1, 2, fm.centro_custo_id ORDER BY 1, 2`, [de, ate]);
}

// ---------------------------------------------------------------- conciliação bancária

async function acessoConta(u:Usuario,id:string){
 const e=await one<{entidade_id:string|null}>("SELECT entidade_id FROM contas WHERE id=$1",[id]);
 if(!e||(e.entidade_id?!(await idsEntidades(u)).includes(e.entidade_id):u.perfil!=="admin"))throw new ErroGerencial("Conta fora do seu acesso.");
}
async function acessoExtrato(u:Usuario,id:string){const l=await one<{conta_id:string}>("SELECT conta_id FROM fin_extrato_linhas WHERE id=$1",[id]);if(!l)throw new ErroGerencial("Linha não encontrada.");await acessoConta(u,l.conta_id);}
export async function importarExtrato(u: Usuario, contaId: string, arquivoNome: string, texto: string, original?:Buffer) {
  exigirGerencial(u, "conciliar");
  uuid.parse(contaId);
  await acessoConta(u,contaId);
  if (texto.length > 5_000_000) throw new ErroGerencial("Arquivo grande demais (máximo 5 MB).");
  const conta = await one<{ id: string }>("SELECT id FROM contas WHERE id = $1 AND ativo", [contaId]);
  if (!conta) throw new ErroGerencial("Conta bancária inexistente ou inativa.");
  const formato = /<OFX>/i.test(texto) ? "ofx" : "csv";
  const lido = formato === "ofx" ? lerOfx(texto) : lerCsvExtrato(texto);
  if (!Array.isArray(lido)) throw new ErroGerencial(lido.erro);
  const hash = createHash("sha256").update(original??texto).digest("hex");
  return transaction(async (c) => {
    await c.query("SELECT 1 FROM contas WHERE id=$1 FOR UPDATE",[contaId])
    const dup = await c.query("SELECT 1 FROM fin_extratos WHERE conta_id = $1 AND arquivo_hash = $2", [contaId, hash]);
    if (dup.rowCount) throw new ErroGerencial("Esse extrato já foi importado nesta conta.");
    const datas = lido.map((l) => l.data).sort();
    const ext = (await c.query(`INSERT INTO fin_extratos (conta_id, arquivo_nome, arquivo_hash, formato, periodo_de, periodo_ate, importado_por) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
      [contaId, arquivoNome.slice(0, 200), hash, formato, datas[0], datas.at(-1), u.id])).rows[0].id as string;
    let novas = 0;
    for (const l of lido as LinhaExtrato[]) {
      const r = await c.query(`INSERT INTO fin_extrato_linhas (extrato_id, conta_id, data, valor, descricao, identificador) VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (conta_id, identificador) DO NOTHING`,
        [ext, contaId, l.data, l.valor, l.descricao, l.identificador]);
      if(!r.rowCount&&(await c.query("SELECT 1 FROM fin_extrato_linhas WHERE conta_id=$1 AND identificador=$2 AND (valor<>$3 OR data<>$4)",[contaId,l.identificador,l.valor,l.data])).rowCount)throw new ErroGerencial("FITID repetido com valor ou data diferente. Confira o arquivo.")
      novas += r.rowCount ?? 0;
    }
    await c.query("UPDATE fin_extratos SET linhas = $2 WHERE id = $1", [ext, novas]);
    await auditar(c, u, "conciliacao.importar", contaId, { extrato: ext, formato, linhas: lido.length, novas });
    return { extrato: ext, lidas: lido.length, novas, repetidas: lido.length - novas };
  });
}

/** Lançamentos realizados da conta ainda sem linha de extrato (inclui os gerados por baixa de título). */
async function lancamentosLivres(contaId: string, de: string, ate: string) {
  return query<{ id: string; data: string; valor: number; tipo: "receita" | "despesa"; descricao: string; documento: string | null }>(
    `SELECT l.id, l.pagamento::text data, l.valor::float valor, l.tipo, l.descricao, l.documento FROM lancamentos l
     WHERE l.conta_id = $1 AND l.situacao = 'realizado' AND l.pagamento BETWEEN ($2::date - 5) AND ($3::date + 5)
       AND NOT EXISTS (SELECT 1 FROM fin_extrato_linhas x WHERE x.lancamento_id = l.id) ORDER BY l.pagamento`, [contaId, de, ate]);
}

export async function conciliarAutomatico(u: Usuario, contaId: string) {
  exigirGerencial(u, "conciliar");
  uuid.parse(contaId);
  await acessoConta(u,contaId);
  const pend = await query<{ id: string; data: string; valor: number }>("SELECT id, data::text data, valor::float valor FROM fin_extrato_linhas WHERE conta_id = $1 AND situacao = 'pendente' ORDER BY data", [contaId]);
  if (!pend.length) return { conciliadas: 0 };
  const livres = await lancamentosLivres(contaId, pend[0].data, pend.at(-1)!.data);
  const pares = sugerirConciliacao(pend, livres);
  return transaction(async (c) => {
    let n = 0;
    for (const p of pares) {
      const r = await c.query(`UPDATE fin_extrato_linhas SET situacao = 'conciliado', lancamento_id = $2, regra = 'automatica', conciliado_por = $3, conciliado_em = now()
        WHERE id = $1 AND situacao = 'pendente' AND NOT EXISTS (SELECT 1 FROM fin_extrato_linhas WHERE lancamento_id = $2)`, [p.linha, p.lancamento, u.id]);
      n += r.rowCount ?? 0;
    }
    await auditar(c, u, "conciliacao.automatica", contaId, { conciliadas: n });
    return { conciliadas: n };
  });
}

export async function conciliarManual(u: Usuario, linhaId: string, lancamentoId: string) {
  exigirGerencial(u, "conciliar");
  uuid.parse(linhaId);
  await acessoExtrato(u,linhaId); uuid.parse(lancamentoId);
  return transaction(async (c) => {
    const l = (await c.query("SELECT conta_id, valor::float valor, situacao FROM fin_extrato_linhas WHERE id = $1 FOR UPDATE", [linhaId])).rows[0];
    if (!l) throw new ErroGerencial("Linha do extrato não encontrada.");
    if (l.situacao !== "pendente") throw new ErroGerencial("Essa linha já foi tratada. Desfaça antes de conciliar de novo.");
    const lc = (await c.query("SELECT conta_id, valor::float valor, tipo, situacao FROM lancamentos WHERE id = $1", [lancamentoId])).rows[0];
    if (!lc || lc.situacao !== "realizado") throw new ErroGerencial("Escolha um lançamento realizado.");
    if (lc.conta_id !== l.conta_id) throw new ErroGerencial("O lançamento é de outra conta bancária.");
    const sinal = lc.tipo === "receita" ? lc.valor : -lc.valor;
    if (Math.round(sinal * 100) !== Math.round(l.valor * 100)) throw new ErroGerencial("Os valores não batem (crédito com receita, débito com despesa, mesmo valor).");
    const usado = await c.query("SELECT 1 FROM fin_extrato_linhas WHERE lancamento_id = $1", [lancamentoId]);
    if (usado.rowCount) throw new ErroGerencial("Esse lançamento já está conciliado com outra linha.");
    await c.query(`UPDATE fin_extrato_linhas SET situacao = 'conciliado', lancamento_id = $2, regra = 'manual', conciliado_por = $3, conciliado_em = now() WHERE id = $1`, [linhaId, lancamentoId, u.id]);
    await auditar(c, u, "conciliacao.manual", linhaId, { lancamento: lancamentoId });
  });
}

export async function ignorarLinha(u: Usuario, linhaId: string, motivo: string) {
  exigirGerencial(u, "conciliar");
  uuid.parse(linhaId);
  await acessoExtrato(u,linhaId);
  const m = motivo.trim();
  if (m.length < 3) throw new ErroGerencial("Diga por que a linha fica fora (ex.: tarifa já lançada no mês, transferência entre contas).");
  await transaction(async (c) => {
    const r = await c.query("UPDATE fin_extrato_linhas SET situacao = 'ignorado', motivo = $2, conciliado_por = $3, conciliado_em = now() WHERE id = $1 AND situacao = 'pendente'", [linhaId, m.slice(0, 300), u.id]);
    if (!r.rowCount) throw new ErroGerencial("Essa linha já foi tratada.");
    await auditar(c, u, "conciliacao.ignorar", linhaId, { motivo: m });
  });
}

export async function desfazerLinha(u: Usuario, linhaId: string) {
  exigirGerencial(u, "conciliar");
  uuid.parse(linhaId);
  await acessoExtrato(u,linhaId);
  await transaction(async (c) => {
    const ant = (await c.query("SELECT situacao, lancamento_id FROM fin_extrato_linhas WHERE id = $1 FOR UPDATE", [linhaId])).rows[0];
    if (!ant || ant.situacao === "pendente") throw new ErroGerencial("Nada a desfazer nessa linha.");
    await c.query("UPDATE fin_extrato_linhas SET situacao = 'pendente', lancamento_id = NULL, regra = NULL, motivo = NULL, conciliado_por = NULL, conciliado_em = NULL WHERE id = $1", [linhaId]);
    await auditar(c, u, "conciliacao.desfazer", linhaId, { situacao_anterior: ant.situacao, lancamento: ant.lancamento_id });
  });
}

export async function painelConciliacao(u: Usuario, contaId: string | null) {
  exigirGerencial(u, "ver");
  const contas = await query<{ id: string; nome: string; banco: string | null; pendentes: number; conciliadas: number; ignoradas: number; ultimo: string | null }>(
    `SELECT c.id, c.nome, c.banco,
            COUNT(x.id) FILTER (WHERE x.situacao = 'pendente')::int pendentes, COUNT(x.id) FILTER (WHERE x.situacao = 'conciliado')::int conciliadas,
            COUNT(x.id) FILTER (WHERE x.situacao = 'ignorado')::int ignoradas, MAX(x.data)::text ultimo
     FROM contas c LEFT JOIN fin_extrato_linhas x ON x.conta_id = c.id WHERE c.ativo AND (c.entidade_id=ANY($1::uuid[]) OR c.entidade_id IS NULL AND $2) GROUP BY c.id ORDER BY c.nome`,[await idsEntidades(u),u.perfil==="admin"]);
  const conta = contas.find((c) => c.id === contaId) ?? contas[0] ?? null;
  if (!conta) return { contas, conta: null, linhas: [], livres: [] };
  const linhas = await query<{ id: string; data: string; valor: number; descricao: string; situacao: string; regra: string | null; motivo: string | null; lancamento_id: string | null; lanc_desc: string | null; lanc_doc: string | null }>(
    `SELECT x.id, x.data::text data, x.valor::float valor, x.descricao, x.situacao, x.regra, x.motivo, x.lancamento_id, l.descricao lanc_desc, l.documento lanc_doc
     FROM fin_extrato_linhas x LEFT JOIN lancamentos l ON l.id = x.lancamento_id WHERE x.conta_id = $1
     ORDER BY (x.situacao = 'pendente') DESC, x.data DESC LIMIT 300`, [conta.id]);
  const pend = linhas.filter((l) => l.situacao === "pendente").map((l) => l.data).sort();
  const livres = pend.length ? await lancamentosLivres(conta.id, pend[0], pend.at(-1)!) : [];
  return { contas, conta, linhas, livres };
}

function converter(buf:Buffer){
const texto=buf.toString("utf8")
return texto.includes("�")?buf.toString("latin1"):texto
}
export async function previaExtrato(u:Usuario,conta:string,f:File){
exigirGerencial(u,"conciliar");await acessoConta(u,conta)
const b=f.size<=3145728?Buffer.from(await f.arrayBuffer()):Buffer.alloc(0)
const hash=sha(b)
try{
if(!b.length||!(/\.(csv|ofx)$/i.test(f.name)))throw new ErroGerencial("Use CSV ou OFX de até 3 MiB.")
const t=converter(b),ofx=/<OFX>/i.test(t)
const a=await one("SELECT numero_conta,conta_digito,codigo_banco FROM contas WHERE id=$1 AND ativo AND verificada_em IS NOT NULL",[conta])
if(!a)throw new ErroGerencial("Valide a conta antes de importar.")
const n=t.match(/<ACCTID>\s*([^<\r\n]+)/i)?.[1],banco=t.match(/<BANKID>\s*([^<\r\n]+)/i)?.[1]
const norm=(v:string)=>v.replace(/\D/g,"").replace(/^0+/,"")
if(ofx&&((n&&(!a.numero_conta||![norm(a.numero_conta),norm(a.numero_conta+(a.conta_digito??""))].includes(norm(n))))||(banco&&a.codigo_banco&&norm(banco)!==norm(a.codigo_banco))||(t.match(/<ACCTID>/ig)?.length??0)>1))throw new ErroGerencial("Conta do OFX divergente ou arquivo de várias contas.")
const l=ofx?lerOfx(t):lerCsvExtrato(t)
if(!Array.isArray(l))throw new ErroGerencial(l.erro)
if(new Set(l.map(x=>x.identificador)).size!==l.length)throw new ErroGerencial("Identificador repetido dentro do arquivo. Confira o extrato original.")
if(l.length>10000||l.length!==(ofx?(t.match(/<STMTTRN>/ig)??[]).length:t.trim().split(/\r?\n/).filter(x=>x.trim()).length-1)||l.some(x=>!z.iso.date().safeParse(x.data).success))throw new ErroGerencial("Há linhas inválidas ou mais de 10 mil movimentos. Confira o extrato.")
return (await one("INSERT INTO fin_previa_extrato(conta,autor,arquivo,hash,conteudo) VALUES($1,$2,$3,$4,$5) RETURNING id",[conta,u.id,f.name.slice(0,150),hash,cifrar(b,hash)]))!.id as string
}catch(err){
await query("INSERT INTO fin_previa_extrato(conta,autor,arquivo,hash,erro) VALUES($1,$2,$3,$4,$5)",[conta,u.id,f.name.slice(0,150),hash,err instanceof ErroGerencial?err.message:"Falha ao abrir o arquivo"])
throw err}
}
export async function consultarPrevia(u:Usuario,conta:string){
await acessoConta(u,conta)
const r=await one("SELECT * FROM fin_previa_extrato WHERE autor=$1 AND conta=$2 AND extrato IS NULL AND erro IS NULL AND criado>now()-interval '30 minutes' ORDER BY criado DESC LIMIT 1",[u.id,conta])
if(!r)return null
const t=converter(abrir(r.conteudo,r.hash))
const l=/<OFX>/i.test(t)?lerOfx(t):lerCsvExtrato(t)
if(!Array.isArray(l))return null
const ids=new Set((await query("SELECT identificador FROM fin_extrato_linhas WHERE conta_id=$1 AND identificador=ANY($2::text[])",[conta,l.map(x=>x.identificador)])).map(x=>x.identificador))
const datas=l.map(x=>x.data).sort()
return {id:r.id,hash:r.hash,nome:r.arquivo,de:datas[0],ate:datas.at(-1),linhas:l,repetidas:l.filter(x=>ids.has(x.identificador)).length}
}
export async function confirmarExtrato(u:Usuario,id:string){
const a=await one("SELECT * FROM fin_previa_extrato WHERE id=$1 AND autor=$2 AND erro IS NULL AND extrato IS NULL AND criado>now()-interval '30 minutes'",[id,u.id])
if(!a)throw new ErroGerencial("Prévia já usada ou expirada.")
try{
const b=abrir(a.conteudo,a.hash)
if(sha(b)!==a.hash)throw new ErroGerencial("Arquivo inconsistente.")
const r=await importarExtrato(u,a.conta,a.arquivo,converter(b),b)
await query("UPDATE fin_previa_extrato SET extrato=$2 WHERE id=$1",[id,r.extrato])
return r
}catch(err){
await query("UPDATE fin_previa_extrato SET erro=$2 WHERE id=$1 AND extrato IS NULL",[id,err instanceof ErroGerencial?err.message:"Falha de importação"])
throw err}
}
