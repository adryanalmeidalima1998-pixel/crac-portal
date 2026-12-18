import {liberar} from "../fiscal/pagamento"
import "server-only";
import {executarPagamento} from "./tesouraria"
import {evento} from "../governanca/base"
import {Falha} from "../fiscal/arquivos"
import type { PoolClient } from "pg";
import { z } from "zod";
import { one, query, transaction } from "../db";
import type { Usuario } from "../auth";
import { idsEntidades } from "../entidades";
import { verificarPagamento,ErroFornecedor } from "../fornecedores/regras";
import { prepararBaixaFonte } from "./fontes";
import { ErroGerencial } from "./gerencial";
import { proximoNumero } from "../numeracao";
import { hojeBR } from "@/lib/periodo";
import { permite, type Acao } from "@/lib/permissoes";
import {
  competenciaDe, gerarParcelas, situacaoParcela, situacaoTitulo, validarBaixa, validarParcelas, valorCaixa,
  type SituacaoTitulo, type TipoTitulo,
} from "@/lib/finance/titulos";

export class ErroFinanceiro extends Error {}

/**
 * Gravação de títulos em produção fica desligada até o clube definir como o portal convive
 * com o sistema financeiro oficial (pendência "integracao_financeira"). Em desenvolvimento e
 * A ativação exige aprovação formal, origem de dados e responsável contábil.
 */
export function gravacaoLiberada() {
  if(process.env.NODE_ENV==="test"&&!process.env.VERCEL_ENV)return true
return process.env.FIN_TITULOS_GRAVACAO==="ativo"&&["portal","integrado"].includes(process.env.FIN_CANAL_OFICIAL??"")&&!!process.env.FIN_ATO_APROVACAO?.trim()&&!!process.env.FIN_RESPONSAVEL_CONTABIL?.trim();
}

function exigir(u: Usuario, acao: Acao) {
  if (!permite(u.perfil, "fin.titulos", acao)) throw new ErroFinanceiro("Seu perfil não pode fazer isso.");
  if (acao !== "ver" && !gravacaoLiberada())
    throw new ErroFinanceiro("A gravação de títulos ainda não está liberada em produção: falta definir a integração com o sistema financeiro oficial.");
}

const PREFIXO: Record<TipoTitulo, string> = { pagar: "CP", receber: "CR" };
const NATUREZA_TIPO: Record<TipoTitulo, string> = { pagar: "despesa", receber: "receita" };

async function auditar(c: PoolClient, u: Usuario, acao: string, alvo: string, detalhes: object) {
  await c.query("INSERT INTO auditoria (usuario_id, acao, alvo, detalhes) VALUES ($1, $2, $3, $4)", [u.id, acao, alvo, JSON.stringify(detalhes)]);
}

// ---------------------------------------------------------------- consulta

export type TituloLinha = {
  id: string; numero: string; tipo: TipoTitulo; descricao: string; documento: string | null;
  entidade_id: string; entidade: string; parceiro_id: string; parceiro: string; natureza: string; centro: string;
  competencia: string; temporada: string | null; valor_total: number; baixado: number; saldo: number;
  proximo_vencimento: string | null; parcelas: number; cancelado: boolean;
  situacao: SituacaoTitulo; vencida: boolean;
};

export type FiltroTitulos = {
  tipo: TipoTitulo; situacao?: string | null; entidade?: string | null; parceiro?: string | null; natureza?: string | null;
  centro?: string | null; q?: string | null; compDe?: string | null; compAte?: string | null; vencDe?: string | null; vencAte?: string | null;
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const uuid = (v?: string | null) => (v && UUID.test(v) ? v : null);
const data = (v?: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);

/** Lista títulos das entidades do usuário. Situação é calculada pelas parcelas e baixas ativas. */
export async function listarTitulos(u: Usuario, f: FiltroTitulos): Promise<TituloLinha[]> {
  exigir(u, "ver");
  const ents = await idsEntidades(u);
  if (!ents.length) return [];
  const p: unknown[] = [f.tipo, ents];
  const w = ["t.tipo = $1", "t.entidade_id = ANY($2::uuid[])"];
  const add = (sql: string, v: unknown) => { p.push(v); w.push(sql.replaceAll("?", `$${p.length}`)); };
  if (uuid(f.entidade)) add("t.entidade_id = ?", f.entidade);
  if (uuid(f.parceiro)) add("t.parceiro_id = ?", f.parceiro);
  if (uuid(f.natureza)) add("t.natureza_id = ?", f.natureza);
  if (uuid(f.centro)) add("t.centro_custo_id = ?", f.centro);
  if (data(f.compDe)) add("t.competencia >= ?", f.compDe);
  if (data(f.compAte)) add("t.competencia <= ?", f.compAte);
  if (data(f.vencDe)) add("EXISTS (SELECT 1 FROM fin_parcelas x WHERE x.titulo_id = t.id AND x.vencimento >= ?)", f.vencDe);
  if (data(f.vencAte)) add("EXISTS (SELECT 1 FROM fin_parcelas x WHERE x.titulo_id = t.id AND x.vencimento <= ?)", f.vencAte);
  if (f.q?.trim()) add("(t.numero ILIKE ? OR t.descricao ILIKE ? OR t.documento ILIKE ? OR pa.nome ILIKE ?)", `%${f.q.trim().replace(/[%_\\]/g, (c) => "\\" + c)}%`);
  const linhas = await query<{
    id: string; numero: string; tipo: TipoTitulo; descricao: string; documento: string | null; entidade_id: string; entidade: string;
    parceiro_id: string; parceiro: string; natureza: string; centro: string; competencia: string; temporada: string | null;
    valor_total: number; cancelado: boolean; parcelas: { valor: number; baixado: number; vencimento: string }[];
  }>(
    `SELECT t.id, t.numero, t.tipo, t.descricao, t.documento, t.entidade_id, e.nome_curto entidade, t.parceiro_id, pa.nome parceiro,
            k.nome natureza, cc.nome centro, to_char(t.competencia, 'YYYY-MM-DD') competencia, t.temporada,
            t.valor_total::float valor_total, t.cancelado_em IS NOT NULL cancelado,
            COALESCE((SELECT json_agg(json_build_object('valor', pc.valor::float, 'vencimento', to_char(pc.vencimento, 'YYYY-MM-DD'),
                'baixado', COALESCE((SELECT SUM(b.valor) FROM fin_baixas b WHERE b.parcela_id = pc.id AND b.estornada_em IS NULL), 0)::float)
                ORDER BY pc.numero) FROM fin_parcelas pc WHERE pc.titulo_id = t.id), '[]') parcelas
     FROM fin_titulos t JOIN entidades e ON e.id = t.entidade_id JOIN parceiros pa ON pa.id = t.parceiro_id
     JOIN categorias k ON k.id = t.natureza_id JOIN centros_custo cc ON cc.id = t.centro_custo_id
     WHERE ${w.join(" AND ")} ORDER BY t.criado_em DESC LIMIT 2000`,
    p,
  );
  const hoje = hojeBR().iso;
  const todas = linhas.map((l) => {
    const s = situacaoTitulo(l.parcelas, hoje, l.cancelado);
    const baixado = l.parcelas.reduce((a, x) => a + x.baixado, 0);
    const abertas = l.parcelas.filter((x) => situacaoParcela(x, hoje).situacao !== "quitado");
    return {
      ...l, parcelas: l.parcelas.length, baixado, saldo: l.cancelado ? 0 : Math.max(0, l.valor_total - baixado),
      proximo_vencimento: abertas[0]?.vencimento ?? null, situacao: s.situacao, vencida: s.vencida,
    };
  });
  const sit = f.situacao;
  return sit && ["aberto", "vencido", "parcial", "quitado", "cancelado"].includes(sit)
    ? todas.filter((t) => (sit === "vencido" ? t.vencida || t.situacao === "vencido" : t.situacao === sit))
    : todas.filter((t) => t.situacao !== "cancelado" || sit === "cancelado");
}

export type TituloDetalhe = TituloLinha & {
  natureza_id: string; centro_custo_id: string; origem_tipo: string; origem_id: string | null; origem_descricao: string | null;
  observacoes: string | null; criado_em: string; criado_por: string | null; cancelado_em: string | null; cancelado_por: string | null;
  motivo_cancelamento: string | null;
  lista_parcelas: { id: string; numero: number; vencimento: string; valor: number; baixado: number; saldo: number; situacao: SituacaoTitulo; vencida: boolean }[];
  baixas: { id: string; parcela: number; data_baixa: string; valor: number; juros: number; multa: number; desconto: number; conta: string | null;
    forma: string | null; observacao: string | null; criado_por: string | null; criado_em: string; estornada_em: string | null;
    estornada_por: string | null; motivo_estorno: string | null }[];
};

/** Um título, só se for de uma entidade do usuário. Fora do escopo, devolve null (a tela responde 404). */
export async function obterTitulo(u: Usuario, id: string): Promise<TituloDetalhe | null> {
  if (!permite(u.perfil, "fin.titulos", "ver") || !UUID.test(id)) return null;
  const ents = await idsEntidades(u);
  const t = await one<Omit<TituloDetalhe, "lista_parcelas" | "baixas" | "situacao" | "vencida" | "baixado" | "saldo" | "proximo_vencimento" | "parcelas">>(
    `SELECT t.id, t.numero, t.tipo, t.descricao, t.documento, t.entidade_id, e.nome entidade, t.parceiro_id, pa.nome parceiro,
            t.natureza_id, k.nome natureza, t.centro_custo_id, cc.nome centro, to_char(t.competencia, 'YYYY-MM-DD') competencia, t.temporada,
            t.valor_total::float valor_total, t.cancelado_em IS NOT NULL cancelado, t.origem_tipo, t.origem_id, t.origem_descricao, t.observacoes,
            to_char(t.criado_em AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI') criado_em, uc.nome criado_por,
            to_char(t.cancelado_em AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI') cancelado_em, ux.nome cancelado_por, t.motivo_cancelamento
     FROM fin_titulos t JOIN entidades e ON e.id = t.entidade_id JOIN parceiros pa ON pa.id = t.parceiro_id
     JOIN categorias k ON k.id = t.natureza_id JOIN centros_custo cc ON cc.id = t.centro_custo_id
     LEFT JOIN usuarios uc ON uc.id = t.criado_por LEFT JOIN usuarios ux ON ux.id = t.cancelado_por
     WHERE t.id = $1 AND t.entidade_id = ANY($2::uuid[])`,
    [id, ents],
  );
  if (!t) return null;
  const parcelas = await query<{ id: string; numero: number; vencimento: string; valor: number; baixado: number }>(
    `SELECT pc.id, pc.numero, to_char(pc.vencimento, 'YYYY-MM-DD') vencimento, pc.valor::float valor,
            COALESCE((SELECT SUM(b.valor) FROM fin_baixas b WHERE b.parcela_id = pc.id AND b.estornada_em IS NULL), 0)::float baixado
     FROM fin_parcelas pc WHERE pc.titulo_id = $1 ORDER BY pc.numero`,
    [id],
  );
  const baixas = await query<TituloDetalhe["baixas"][number]>(
    `SELECT b.id, pc.numero parcela, to_char(b.data_baixa, 'YYYY-MM-DD') data_baixa, b.valor::float valor, b.juros::float juros, b.multa::float multa,
            b.desconto::float desconto, ct.nome conta, b.forma, b.observacao, uc.nome criado_por,
            to_char(b.criado_em AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI') criado_em,
            to_char(b.estornada_em AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI') estornada_em, ue.nome estornada_por, b.motivo_estorno
     FROM fin_baixas b JOIN fin_parcelas pc ON pc.id = b.parcela_id LEFT JOIN contas ct ON ct.id = b.conta_id
     LEFT JOIN usuarios uc ON uc.id = b.criado_por LEFT JOIN usuarios ue ON ue.id = b.estornada_por
     WHERE pc.titulo_id = $1 ORDER BY b.criado_em`,
    [id],
  );
  const hoje = hojeBR().iso;
  const s = situacaoTitulo(parcelas, hoje, t.cancelado);
  const baixado = parcelas.reduce((a, x) => a + x.baixado, 0);
  const lista = parcelas.map((p) => ({ ...p, saldo: Math.max(0, Math.round((p.valor - p.baixado) * 100) / 100), ...situacaoParcela(p, hoje) }));
  return {
    ...t, lista_parcelas: lista, baixas, situacao: s.situacao, vencida: s.vencida, baixado,
    saldo: t.cancelado ? 0 : Math.max(0, Math.round((t.valor_total - baixado) * 100) / 100),
    proximo_vencimento: lista.find((x) => x.situacao !== "quitado")?.vencimento ?? null, parcelas: lista.length,
  };
}

// ---------------------------------------------------------------- gravação

const dinheiro = z.coerce.number().finite().min(0.01, "Valor precisa ser maior que zero.").max(999_999_999);
const dataIso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida.");

export const NovoTitulo = z.object({
  tipo: z.enum(["pagar", "receber"]),
  entidade_id: z.string().uuid("Escolha a entidade."),
  parceiro_id: z.string().uuid("Escolha o parceiro."),
  natureza_id: z.string().uuid("Escolha a natureza financeira."),
  centro_custo_id: z.string().uuid("Escolha o centro de custo."),
  descricao: z.string().trim().min(2, "Descreva o título.").max(300),
  documento: z.string().trim().max(80).optional().transform((v) => v || null),
  competencia: z.string().transform((v, ctx) => competenciaDe(v) ?? (ctx.addIssue({ code: "custom", message: "Competência inválida." }), z.NEVER)),
  temporada: z.string().trim().regex(/^(\d{4})?$/, "Temporada inválida.").optional().transform((v) => v || null),
  valor_total: dinheiro,
  parcelas: z.array(z.object({ vencimento: dataIso, valor: dinheiro })).min(1).max(360),
  origem_tipo: z.enum(["manual", "folha", "contrato", "pedido_compra", "patrocinio", "importacao", "documento_fiscal","reembolso"]).default("manual"),
  origem_id: z.string().trim().max(80).optional().transform((v) => v || null),
  origem_descricao: z.string().trim().max(200).optional().transform((v) => v || null),
  observacoes: z.string().trim().max(2000).optional().transform((v) => v || null),
  chave_envio: z.string().uuid(),
});
export type NovoTitulo = z.infer<typeof NovoTitulo>;

export { gerarParcelas };

/**
 * Grava título e parcelas dentro de uma transação já aberta (usado também pela conferência fiscal). Quem chama confere permissão e acesso.
 */
export async function inserirTitulo(c: PoolClient, u: Usuario, dados: NovoTitulo): Promise<{ id: string; numero: string; repetido: boolean }> {
  const erro = validarParcelas(dados.valor_total, dados.parcelas);
  if (erro) throw new ErroFinanceiro(erro);
  const ok = await c.query(
    `SELECT (SELECT ativa FROM entidades WHERE id = $1) ent, (SELECT ativo FROM parceiros WHERE id = $2) par,
            (SELECT tipo FROM categorias WHERE id = $3 AND ativo) nat, (SELECT ativo AND (entidade_id IS NULL OR entidade_id=$1) FROM centros_custo WHERE id = $4) cc`,
    [dados.entidade_id, dados.parceiro_id, dados.natureza_id, dados.centro_custo_id],
  );
  const r = ok.rows[0];
  if (!r.ent) throw new ErroFinanceiro("Entidade inativa ou inexistente.");
  if (!r.par) throw new ErroFinanceiro("Parceiro inativo ou inexistente.");
  if (r.nat !== NATUREZA_TIPO[dados.tipo]) throw new ErroFinanceiro(`A natureza precisa ser de ${NATUREZA_TIPO[dados.tipo]}.`);
  if (!r.cc) throw new ErroFinanceiro("Centro de custo inativo ou inexistente.");
  const numero = await proximoNumero(c, PREFIXO[dados.tipo], Number(dados.competencia.slice(0, 4)));
  const ins = await c.query<{ id: string }>(
    `INSERT INTO fin_titulos (numero, tipo, entidade_id, parceiro_id, natureza_id, centro_custo_id, descricao, documento, competencia, temporada,
       valor_total, origem_tipo, origem_id, origem_descricao, observacoes, chave_envio, criado_por)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
     ON CONFLICT (chave_envio) DO NOTHING RETURNING id`,
    [numero, dados.tipo, dados.entidade_id, dados.parceiro_id, dados.natureza_id, dados.centro_custo_id, dados.descricao, dados.documento,
      dados.competencia, dados.temporada, dados.valor_total, dados.origem_tipo, dados.origem_id, dados.origem_descricao, dados.observacoes,
      dados.chave_envio, u.id],
  );
  if (!ins.rows[0]) {
    // Outro envio com a mesma chave gravou primeiro: devolve aquele.
    const outro = await c.query<{ id: string; numero: string }>("SELECT id, numero FROM fin_titulos WHERE chave_envio = $1", [dados.chave_envio]);
    return { ...outro.rows[0], repetido: true };
  }
  const id = ins.rows[0].id;
  for (const [i, p] of dados.parcelas.entries())
    await c.query("INSERT INTO fin_parcelas (titulo_id, numero, vencimento, valor) VALUES ($1, $2, $3, $4)", [id, i + 1, p.vencimento, p.valor]);
  await auditar(c, u, "titulo.incluir", numero, { id, tipo: dados.tipo, valor: dados.valor_total, parcelas: dados.parcelas.length, entidade: dados.entidade_id, origem: dados.origem_tipo });
  return { id, numero, repetido: false };
}

/** Cria o título com parcelas numa transação. Reenvio com a mesma chave devolve o mesmo título. */
export async function criarTitulo(u: Usuario, dados: NovoTitulo): Promise<{ id: string; numero: string; repetido: boolean }> {
  exigir(u, "incluir");
  if(["pedido_compra","documento_fiscal","reembolso","folha"].includes(dados.origem_tipo))throw new ErroFinanceiro("Use a conferência fiscal para gerar títulos de compras.");
  const erro = validarParcelas(dados.valor_total, dados.parcelas);
  if (erro) throw new ErroFinanceiro(erro);
  const ents = await idsEntidades(u);
  if (!ents.includes(dados.entidade_id)) throw new ErroFinanceiro("Entidade fora do seu acesso.");
  return transaction(async (c) => {
    const ja = await c.query<{ id: string; numero: string }>("SELECT id, numero FROM fin_titulos WHERE chave_envio = $1", [dados.chave_envio]);
    if (ja.rows[0]) return { ...ja.rows[0], repetido: true };
    return inserirTitulo(c, u, dados);
  });
}

export const AlterarTitulo = z.object({
  id: z.string().uuid(),
  descricao: z.string().trim().min(2, "Descreva o título.").max(300),
  documento: z.string().trim().max(80).optional().transform((v) => v || null),
  natureza_id: z.string().uuid(),
  centro_custo_id: z.string().uuid(),
  competencia: z.string().transform((v, ctx) => competenciaDe(v) ?? (ctx.addIssue({ code: "custom", message: "Competência inválida." }), z.NEVER)),
  temporada: z.string().trim().regex(/^(\d{4})?$/, "Temporada inválida.").optional().transform((v) => v || null),
  observacoes: z.string().trim().max(2000).optional().transform((v) => v || null),
});

/** Altera dados descritivos. Valor e parcelas não mudam por aqui (para isso: cancelar e lançar de novo). */
export async function alterarTitulo(u: Usuario, dados: z.infer<typeof AlterarTitulo>) {
  exigir(u, "alterar");
  const t = await obterTitulo(u, dados.id);
  if (!t) throw new ErroFinanceiro("Título não encontrado.");
  if (["documento_fiscal","reembolso","folha"].includes(t.origem_tipo)||t.cancelado) throw new ErroFinanceiro("Título fiscal ou cancelado não pode ser alterado.");
  await transaction(async (c) => {
    await c.query("SELECT 1 FROM fin_titulos WHERE id=$1 FOR UPDATE",[dados.id]);
    if((await c.query("SELECT 1 FROM fin_fonte_rateios WHERE titulo_id=$1 UNION ALL SELECT 1 FROM fin_adiantamentos WHERE titulo_id=$1 UNION ALL SELECT 1 FROM fin_documentos_fiscais WHERE titulo_id=$1",[dados.id])).rowCount&&(t.natureza_id!==dados.natureza_id||t.centro_custo_id!==dados.centro_custo_id||t.competencia!==dados.competencia))throw new ErroFinanceiro("Título classificado: não altere natureza, centro ou competência.");
    if(!(await c.query("SELECT 1 FROM centros_custo WHERE id=$1 AND ativo AND (entidade_id IS NULL OR entidade_id=$2)",[dados.centro_custo_id,t.entidade_id])).rowCount)throw new ErroFinanceiro("Centro incompatível.");
    const nat = await c.query<{ tipo: string }>("SELECT tipo FROM categorias WHERE id = $1 AND ativo", [dados.natureza_id]);
    if (nat.rows[0]?.tipo !== NATUREZA_TIPO[t.tipo]) throw new ErroFinanceiro(`A natureza precisa ser de ${NATUREZA_TIPO[t.tipo]}.`);
    await c.query(
      `UPDATE fin_titulos SET descricao=$2, documento=$3, natureza_id=$4, centro_custo_id=$5, competencia=$6, temporada=$7, observacoes=$8, atualizado_em=now()
       WHERE id=$1`,
      [dados.id, dados.descricao, dados.documento, dados.natureza_id, dados.centro_custo_id, dados.competencia, dados.temporada, dados.observacoes],
    );
    await auditar(c, u, "titulo.alterar", t.numero, { id: t.id, antes: { descricao: t.descricao, natureza: t.natureza_id, centro: t.centro_custo_id, competencia: t.competencia } });
  });
}

export const NovaBaixa = z.object({
  autorizacao:z.uuid().optional(),comprovante:z.union([z.uuid(),z.literal("")]).optional(),favorecido:z.string().max(30).optional(),
  parcela_id: z.string().uuid(),
  data_baixa: dataIso,
  valor: dinheiro,
  juros: z.coerce.number().min(0).max(999_999_999).default(0),
  multa: z.coerce.number().min(0).max(999_999_999).default(0),
  desconto: z.coerce.number().min(0).max(999_999_999).default(0),
  conta_id: z.string().uuid().optional().or(z.literal("")).transform((v) => v || null),
  forma: z.enum(["pix", "transferencia", "boleto", "dinheiro", "cartao", "cheque", "outra"]).optional().or(z.literal("")).transform((v) => v || null),
  observacao: z.string().trim().max(500).optional().transform((v) => v || null),
  chave_envio: z.string().uuid(),
});

/**
 * Baixa (pagamento ou recebimento) de uma parcela. Trava a parcela, confere o saldo,
 * grava a baixa e o lançamento realizado no caixa. Reenvio com a mesma chave não duplica.
 */
export async function baixarParcela(u: Usuario, dados: z.infer<typeof NovaBaixa>) {
  exigir(u, "baixar");
  const ents = await idsEntidades(u);
  return transaction(async (c) => {
    const ja = await c.query<{ id: string; titulo_id: string }>(
      "SELECT b.id, pc.titulo_id FROM fin_baixas b JOIN fin_parcelas pc ON pc.id = b.parcela_id JOIN fin_titulos t ON t.id=pc.titulo_id WHERE b.chave_envio = $1 AND b.parcela_id=$2 AND t.entidade_id=ANY($3::uuid[])", [dados.chave_envio,dados.parcela_id,ents]);
    if (ja.rows[0]) return { id: ja.rows[0].id, titulo_id: ja.rows[0].titulo_id, repetido: true };
    const r = await c.query<{
      titulo_id: string; numero: string; tipo: TipoTitulo; entidade_id: string; cancelado: boolean; valor: number; natureza_id: string;
      centro_custo_id: string; competencia: string; descricao: string; parceiro: string; parcela: number;
    }>(
      `SELECT t.id titulo_id, t.numero, t.tipo, t.entidade_id, t.cancelado_em IS NOT NULL cancelado, pc.valor::float valor, t.natureza_id,
              t.centro_custo_id, to_char(t.competencia, 'YYYY-MM-DD') competencia, t.descricao, pa.nome parceiro, pc.numero parcela
       FROM fin_parcelas pc JOIN fin_titulos t ON t.id = pc.titulo_id JOIN parceiros pa ON pa.id = t.parceiro_id
       WHERE pc.id = $1 FOR UPDATE OF pc,t`,
      [dados.parcela_id],
    );
    const p = r.rows[0];
    if (!p || !ents.includes(p.entidade_id)) throw new ErroFinanceiro("Parcela não encontrada.");
    if (p.cancelado) throw new ErroFinanceiro("Título cancelado não recebe baixa.");
    const pago = await c.query<{ s: number }>("SELECT COALESCE(SUM(valor), 0)::float s FROM fin_baixas WHERE parcela_id = $1 AND estornada_em IS NULL", [dados.parcela_id]);
    const erro = validarBaixa({ valor: p.valor, baixado: pago.rows[0].s }, dados.valor);
    if (erro) throw new ErroFinanceiro(erro);
    const caixa = valorCaixa(dados);
    if (!(caixa > 0)) throw new ErroFinanceiro("O desconto não pode zerar o valor da baixa.");
    if (dados.conta_id) {
      const ct = await c.query<{ ok: boolean }>("SELECT (entidade_id = $2 AND verificada_em IS NOT NULL) ok FROM contas WHERE id = $1 AND ativo", [dados.conta_id, p.entidade_id]);
      if (!ct.rows[0]?.ok) throw new ErroFinanceiro("Conta bancária inválida para esta entidade.");
    }
    let rateio: {id:string;valor:number}[];try{rateio=await prepararBaixaFonte(c,p.titulo_id,dados.conta_id,dados.data_baixa,dados.valor,!!(dados.juros||dados.multa||dados.desconto));}catch(e){throw new ErroFinanceiro(e instanceof ErroGerencial||e instanceof Error?e.message:"Fonte inválida.");}
    const fontes = (await c.query("SELECT DISTINCT fonte_id FROM fin_fonte_rateios WHERE id=ANY($1::uuid[])",[rateio.map(x=>x.id)])).rows.map(x=>x.fonte_id);
    try{await verificarPagamento(c,p.titulo_id,dados.data_baixa,fontes)}catch(e){if(e instanceof ErroFornecedor)throw new ErroFinanceiro(e.message);throw e}
    const trava=await liberar(c,p.titulo_id,dados);if(trava)throw new ErroFinanceiro(trava);
    let ordem
    if(p.tipo==="pagar")try{ordem=await executarPagamento(c,u,dados)}catch(e){if(e instanceof Falha)throw new ErroFinanceiro(e.message);throw e}
    const lanc = await c.query<{ id: string }>(
      `INSERT INTO lancamentos (tipo, descricao, categoria_id, centro_custo_id, conta_id, contraparte, documento, competencia, vencimento, pagamento,
         valor, situacao, origem, criado_por,entidade_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $9, $10, 'realizado', 'baixa_titulo', $11,$12) RETURNING id`,
      [p.tipo === "pagar" ? "despesa" : "receita", `${p.numero} parc. ${p.parcela}: ${p.descricao}`.slice(0, 300), p.natureza_id, p.centro_custo_id,
        dados.conta_id, p.parceiro, p.numero, p.competencia, dados.data_baixa, caixa, u.id,p.entidade_id],
    );
    const b = await c.query<{ id: string }>(
      `INSERT INTO fin_baixas (parcela_id, data_baixa, valor, juros, multa, desconto, conta_id, forma, observacao, lancamento_id, chave_envio, criado_por)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`,
      [dados.parcela_id, dados.data_baixa, dados.valor, dados.juros, dados.multa, dados.desconto, dados.conta_id, dados.forma, dados.observacao,
        lanc.rows[0].id, dados.chave_envio, u.id],
    );
    for(const r of rateio)await c.query("INSERT INTO fin_fonte_baixas(baixa_id,rateio_id,valor) VALUES($1,$2,$3)",[b.rows[0].id,r.id,r.valor/100]);
    if(dados.comprovante&&(await c.query("SELECT 1 FROM fin_titulos WHERE id=$1 AND origem_tipo='documento_fiscal' AND EXISTS(SELECT 1 FROM fin_documentos_fiscais WHERE id::text=split_part(origem_id,'#',1) AND estado<>'legado')",[p.titulo_id])).rowCount)await c.query("INSERT INTO fin_provas VALUES($1,$2)",[b.rows[0].id,dados.comprovante]);
    if(ordem){
      await c.query("UPDATE fin_autorizacoes SET estado='executada',baixa=$2,prova=$3 WHERE id=$1",[ordem.id,b.rows[0].id,dados.comprovante])
      await evento(c,u,ordem.e,"pagamento",ordem.id,"baixa",{baixa:b.rows[0].id,comprovante:dados.comprovante})
    }
    await c.query("UPDATE lancamentos SET origem_id = $2 WHERE id = $1", [lanc.rows[0].id, b.rows[0].id]);
    for(const id of fontes)try{await c.query("SELECT fin_checar_caixa($1)",[id])}catch{throw new ErroFinanceiro("Caixa insuficiente ou vinculado a outra rubrica.");}
    await auditar(c, u, "titulo.baixar", p.numero, { titulo: p.titulo_id, parcela: p.parcela, baixa: b.rows[0].id, valor: dados.valor, caixa, data: dados.data_baixa });
    return { id: b.rows[0].id, titulo_id: p.titulo_id, repetido: false };
  });
}

/** Estorno: a baixa continua registrada, marcada como estornada, e o lançamento de caixa é cancelado. */
export async function estornarBaixa(u: Usuario, baixaId: string, motivo: string): Promise<string> {
  exigir(u, "estornar");
  const m = motivo.trim();
  if (m.length < 5) throw new ErroFinanceiro("Explique o motivo do estorno.");
  const ents = await idsEntidades(u);
  return transaction(async (c) => {
    const r = await c.query<{ numero: string; entidade_id: string; estornada: boolean; lancamento_id: string | null; titulo_id: string }>(
      `SELECT t.numero, t.entidade_id, b.estornada_em IS NOT NULL estornada, b.lancamento_id, t.id titulo_id
       FROM fin_baixas b JOIN fin_parcelas pc ON pc.id = b.parcela_id JOIN fin_titulos t ON t.id = pc.titulo_id
       WHERE b.id = $1 FOR UPDATE OF b`,
      [baixaId],
    );
    const b = r.rows[0];
    if (!b || !ents.includes(b.entidade_id)) throw new ErroFinanceiro("Baixa não encontrada.");
    if((await c.query("SELECT 1 FROM fin_extrato_linhas WHERE lancamento_id=$1 AND situacao='conciliado'",[b.lancamento_id])).rowCount)throw new ErroFinanceiro("Desfaça a conciliação antes do estorno.");
    if (b.estornada) throw new ErroFinanceiro("Esta baixa já foi estornada.");
    await c.query("SELECT f.id FROM fin_fontes f WHERE f.id IN(SELECT r.fonte_id FROM fin_fonte_baixas x JOIN fin_fonte_rateios r ON r.id=x.rateio_id WHERE x.baixa_id=$1) ORDER BY f.id FOR UPDATE",[baixaId]);
    await c.query("UPDATE fin_autorizacoes SET estado='invalidada' WHERE parcela IN(SELECT id FROM fin_parcelas WHERE titulo_id=$1) AND estado IN ('pendente','autorizada')",[b.titulo_id])
    await c.query("UPDATE fin_baixas SET estornada_em = now(), estornada_por = $2, motivo_estorno = $3 WHERE id = $1", [baixaId, u.id, m.slice(0, 500)]);
    if (b.lancamento_id) await c.query("UPDATE lancamentos SET situacao = 'cancelado', atualizado_em = now() WHERE id = $1", [b.lancamento_id]);
    const fontesEstorno=await c.query("SELECT DISTINCT f.id,f.status FROM fin_fontes f JOIN fin_fonte_rateios r ON r.fonte_id=f.id JOIN fin_fonte_baixas x ON x.rateio_id=r.id WHERE x.baixa_id=$1",[baixaId]);
    for(const f of fontesEstorno.rows){if(f.status!=="ativa")throw new ErroFinanceiro("Fonte encerrada.");try{await c.query("SELECT fin_checar_caixa($1)",[f.id])}catch{throw new ErroFinanceiro("O estorno deixaria caixa vinculado negativo.")}}
    await auditar(c, u, "titulo.estornar", b.numero, { titulo: b.titulo_id, baixa: baixaId, motivo: m });
    return b.titulo_id;
  });
}

/** Cancela o título (só sem baixas ativas). Fica registrado quem cancelou, quando e por quê. */
export async function cancelarTitulo(u: Usuario, tituloId: string, motivo: string) {
  exigir(u, "cancelar");
  const m = motivo.trim();
  if (m.length < 5) throw new ErroFinanceiro("Explique o motivo do cancelamento.");
  const ents = await idsEntidades(u);
  await transaction(async (c) => {
    const r = await c.query<{ numero: string; entidade_id: string; cancelado: boolean; ativas: number }>(
      `SELECT t.numero, t.entidade_id, t.cancelado_em IS NOT NULL cancelado,
              (SELECT COUNT(*) FROM fin_baixas b JOIN fin_parcelas pc ON pc.id = b.parcela_id WHERE pc.titulo_id = t.id AND b.estornada_em IS NULL)::int ativas
       FROM fin_titulos t WHERE t.id = $1 FOR UPDATE`,
      [tituloId],
    );
    const t = r.rows[0];
    if((await c.query("SELECT 1 FROM fin_titulos WHERE id=$1 AND origem_tipo IN ('documento_fiscal','reembolso','folha')",[tituloId])).rowCount)throw new ErroFinanceiro("Cancele pela Central fiscal.");
    if (!t || !ents.includes(t.entidade_id)) throw new ErroFinanceiro("Título não encontrado.");
    if (t.cancelado) throw new ErroFinanceiro("O título já está cancelado.");
    if((await c.query("SELECT 1 FROM fin_documentos_fiscais WHERE titulo_id=$1",[tituloId])).rowCount)throw new ErroFinanceiro("Estorne o recebimento associado antes de cancelar.");
    if (t.ativas > 0) throw new ErroFinanceiro("Estorne as baixas antes de cancelar o título.");
    await c.query("UPDATE fin_titulos SET cancelado_em = now(), cancelado_por = $2, motivo_cancelamento = $3, atualizado_em = now() WHERE id = $1", [tituloId, u.id, m.slice(0, 500)]);
    await auditar(c, u, "titulo.cancelar", t.numero, { titulo: tituloId, motivo: m });
  });
}

/** Pendências financeiras do usuário (entidades dele), para a tela inicial e o sino. */
export async function pendenciasFinanceiras(u: Usuario) {
  if (!permite(u.perfil, "fin.titulos", "ver")) return null;
  const ents = await idsEntidades(u);
  if (!ents.length) return null;
  const hoje = hojeBR().iso;
  const r = await one<{ pagar_venc: number; pagar_venc_qtd: number; receber_venc: number; receber_venc_qtd: number; pagar_7: number; pagar_7_qtd: number; receber_7: number; receber_7_qtd: number }>(
    `WITH p AS (
       SELECT t.tipo, pc.vencimento, pc.valor - COALESCE((SELECT SUM(b.valor) FROM fin_baixas b WHERE b.parcela_id = pc.id AND b.estornada_em IS NULL), 0) saldo
       FROM fin_parcelas pc JOIN fin_titulos t ON t.id = pc.titulo_id
       WHERE t.cancelado_em IS NULL AND t.entidade_id = ANY($1::uuid[]))
     SELECT
       COALESCE(SUM(saldo) FILTER (WHERE tipo='pagar' AND vencimento < $2), 0)::float pagar_venc,
       COUNT(*) FILTER (WHERE tipo='pagar' AND vencimento < $2)::int pagar_venc_qtd,
       COALESCE(SUM(saldo) FILTER (WHERE tipo='receber' AND vencimento < $2), 0)::float receber_venc,
       COUNT(*) FILTER (WHERE tipo='receber' AND vencimento < $2)::int receber_venc_qtd,
       COALESCE(SUM(saldo) FILTER (WHERE tipo='pagar' AND vencimento BETWEEN $2 AND ($2::date + 7)), 0)::float pagar_7,
       COUNT(*) FILTER (WHERE tipo='pagar' AND vencimento BETWEEN $2 AND ($2::date + 7))::int pagar_7_qtd,
       COALESCE(SUM(saldo) FILTER (WHERE tipo='receber' AND vencimento BETWEEN $2 AND ($2::date + 7)), 0)::float receber_7,
       COUNT(*) FILTER (WHERE tipo='receber' AND vencimento BETWEEN $2 AND ($2::date + 7))::int receber_7_qtd
     FROM p WHERE saldo > 0`,
    [ents, hoje],
  );
  return r;
}

// A antecipação usa o próprio título da compra, pelo total autorizado. As notas
// posteriores comprovam o fornecimento e liberam saldo, sem novo contas a pagar.
export async function abrirAdiantamento(u:Usuario,d:{pedido:string;limite:number;vencimento:string;evidencia:string;chave:string}){
 exigir(u,"incluir");if(!permite(u.perfil,"fin.gerencial","orcar")||u.trocar_senha)throw new ErroGerencial("Sem autorização para adiantar.");
 const ents=await idsEntidades(u);
 return transaction(async c=>{
 const p=(await c.query(`SELECT p.*,p.data_pedido::text dia,k.centro_id,k.natureza_id FROM cmp_pedidos p JOIN fin_fonte_rateios r ON r.pedido_id=p.id JOIN fin_rubricas k ON k.id=r.rubrica_id WHERE p.id=$1 AND p.entidade_id=ANY($2::uuid[]) AND p.status IN ('aprovado','enviado') ORDER BY r.valor DESC LIMIT 1 FOR UPDATE OF p`,[d.pedido,ents])).rows[0];
 if(p?.regra)throw new ErroGerencial("Este fluxo requer conferência antes do pagamento.");
 if(!p||d.limite>Number(p.total)||!p.dia)throw new ErroGerencial("Confira o pedido aprovado e o limite autorizado.");
 if((await c.query(`SELECT 1 FROM cmp_recebimentos WHERE pedido_id=$1 AND status='confirmado' UNION ALL SELECT 1 FROM fin_adiantamentos a JOIN fin_titulos t ON t.id=a.titulo_id WHERE a.pedido_id=$1 AND t.cancelado_em IS NULL`,[p.id])).rowCount)throw new ErroGerencial("Pedido já faturado ou antecipado.");
 const t=await inserirTitulo(c,u,NovoTitulo.parse({tipo:"pagar",entidade_id:p.entidade_id,parceiro_id:p.fornecedor_id,natureza_id:p.natureza_id,centro_custo_id:p.centro_id,descricao:"Compra com adiantamento · "+p.numero,competencia:p.dia,valor_total:Number(p.total),parcelas:[{vencimento:d.vencimento,valor:Number(p.total)}],origem_tipo:"pedido_compra",origem_id:p.id,origem_descricao:p.numero,chave_envio:d.chave}));
 if(t.repetido)throw new ErroGerencial("Chave já utilizada.");
 await c.query("INSERT INTO fin_adiantamentos(titulo_id,pedido_id,limite,evidencia,autor) VALUES($1,$2,$3,$4,$5)",[t.id,p.id,d.limite,d.evidencia,u.id]);
 await auditar(c,u,"titulo.adiantamento",t.numero,{pedido:p.id,limite:d.limite,evidencia:d.evidencia});
 });
}
