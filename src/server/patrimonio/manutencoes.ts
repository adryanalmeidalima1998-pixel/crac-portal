import "server-only";
import type { PoolClient } from "pg";
import { z } from "zod";
import { one, query, transaction } from "../db";
import type { Usuario } from "../auth";
import { proximoNumero } from "../numeracao";
import { ErroPatrimonio, UUID, entidadesPat, hoje, historico, lerHistorico, like, pode } from "./comum";
import { permite } from "@/lib/permissoes";
import type { StatusRequisicao } from "@/lib/compras/requisicoes";
import { apurarCusto, atrasada, podeMudarSituacao, SITUACOES_MANUTENCAO, type LinhaCusto, type SituacaoManutencao } from "@/lib/patrimonio/regras";

const idOpc = z.string().uuid().optional().nullable().or(z.literal("")).transform((v) => v || null);
export const ManutencaoEntrada = z.object({
  imovel_id: idOpc,
  bem_id: idOpc,
  titulo: z.string().trim().min(3, "Dê um título à ordem.").max(160),
  descricao: z.string().trim().max(4000).optional().nullable().transform((v) => v || null),
  tipo: z.enum(["corretiva", "preventiva", "melhoria"]).default("corretiva"),
  prioridade: z.enum(["baixa", "normal", "alta", "urgente"]).default("normal"),
  responsavel_id: z.string().uuid("Escolha o responsável."),
  prazo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe o prazo."),
  custo_previsto: z.coerce.number().min(0, "Custo previsto inválido.").max(999_999_999).default(0),
  chave_envio: z.string().uuid(),
});
export type ManutencaoEntrada = z.infer<typeof ManutencaoEntrada>;

type Travada = { id: string; numero: string; entidade_id: string; situacao: SituacaoManutencao; responsavel_id: string; bem_id: string | null; imovel_id: string | null };
async function travar(c: PoolClient, u: Usuario, id: string): Promise<Travada> {
  if (!UUID.test(id)) throw new ErroPatrimonio("Ordem de manutenção não encontrada.");
  const m = (await c.query<Travada>("SELECT id, numero, entidade_id, situacao, responsavel_id, bem_id, imovel_id FROM pat_manutencoes WHERE id = $1 FOR UPDATE", [id])).rows[0];
  if (!m || !(await entidadesPat(u)).includes(m.entidade_id)) throw new ErroPatrimonio("Ordem de manutenção não encontrada.");
  return m;
}
/** Conduz a ordem: quem tem a ação "manutencao" ou o responsável por ela. */
const conduz = (u: Usuario, m: { responsavel_id: string }) => pode(u, "manutencao") || (pode(u, "ver") && m.responsavel_id === u.id);

async function alvo(c: PoolClient, u: Usuario, d: Pick<ManutencaoEntrada, "imovel_id" | "bem_id">) {
  if (!d.imovel_id && !d.bem_id) throw new ErroPatrimonio("Escolha o imóvel, o espaço ou o bem.");
  const ents = await entidadesPat(u);
  let entidade: string | null = null;
  if (d.imovel_id) {
    const i = (await c.query<{ entidade_id: string }>("SELECT entidade_id FROM pat_imoveis WHERE id = $1", [d.imovel_id])).rows[0];
    if (!i || !ents.includes(i.entidade_id)) throw new ErroPatrimonio("Imóvel não encontrado.");
    entidade = i.entidade_id;
  }
  if (d.bem_id) {
    const b = (await c.query<{ entidade_id: string; situacao: string }>("SELECT entidade_id, situacao FROM pat_bens WHERE id = $1", [d.bem_id])).rows[0];
    if (!b || !ents.includes(b.entidade_id)) throw new ErroPatrimonio("Bem não encontrado.");
    if (b.situacao === "baixado") throw new ErroPatrimonio("Bem baixado não recebe manutenção.");
    if (entidade && entidade !== b.entidade_id) throw new ErroPatrimonio("O bem e o imóvel são de entidades diferentes.");
    entidade = b.entidade_id;
  }
  return entidade!;
}

export async function criarManutencao(u: Usuario, d: ManutencaoEntrada) {
  if (!pode(u, "manutencao")) throw new ErroPatrimonio("Seu perfil não abre ordens de manutenção.");
  return transaction(async (c) => {
    const ja = (await c.query<{ id: string }>("SELECT id FROM pat_manutencoes WHERE chave_envio = $1", [d.chave_envio])).rows[0];
    if (ja) return ja.id;
    const entidade = await alvo(c, u, d);
    if (!(await c.query("SELECT 1 FROM usuarios WHERE id = $1 AND ativo", [d.responsavel_id])).rowCount) throw new ErroPatrimonio("Responsável inativo.");
    const numero = await proximoNumero(c, "OM", Number(hoje().slice(0, 4)));
    const r = await c.query<{ id: string }>(
      `INSERT INTO pat_manutencoes (numero, entidade_id, imovel_id, bem_id, titulo, descricao, tipo, prioridade, responsavel_id, prazo, custo_previsto, chave_envio, criado_por)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id`,
      [numero, entidade, d.imovel_id, d.bem_id, d.titulo, d.descricao, d.tipo, d.prioridade, d.responsavel_id, d.prazo, d.custo_previsto, d.chave_envio, u.id]);
    const id = r.rows[0].id;
    if (d.bem_id) {
      const b = await c.query("UPDATE pat_bens SET situacao = 'em_manutencao', atualizado_em = now() WHERE id = $1 AND situacao = 'em_uso' RETURNING id", [d.bem_id]);
      if (b.rowCount) await historico(c, u, "bem", d.bem_id, "em_manutencao", { ordem: numero });
    }
    await historico(c, u, "manutencao", id, "criar", { numero, titulo: d.titulo, custo_previsto: d.custo_previsto, prazo: d.prazo });
    return id;
  });
}

export async function atualizarManutencao(u: Usuario, id: string, d: ManutencaoEntrada) {
  await transaction(async (c) => {
    const m = await travar(c, u, id);
    if (!conduz(u, m)) throw new ErroPatrimonio("Só o responsável ou quem conduz manutenções altera esta ordem.");
    if (!SITUACOES_MANUTENCAO[m.situacao].aberta) throw new ErroPatrimonio("Ordem concluída ou cancelada não é alterada. Reabra antes, se precisar.");
    const entidade = await alvo(c, u, d);
    if (entidade !== m.entidade_id) throw new ErroPatrimonio("O novo local é de outra entidade.");
    // Trocar o responsável é decisão de quem conduz manutenções, não do próprio responsável.
    if (d.responsavel_id !== m.responsavel_id && !pode(u, "manutencao")) throw new ErroPatrimonio("Só quem conduz manutenções troca o responsável.");
    const a = (await c.query("SELECT titulo, descricao, tipo, prioridade, responsavel_id, to_char(prazo,'YYYY-MM-DD') prazo, custo_previsto::float custo_previsto, imovel_id, bem_id FROM pat_manutencoes WHERE id = $1", [id])).rows[0];
    const mudou: Record<string, { de: unknown; para: unknown }> = {};
    for (const k of ["titulo", "descricao", "tipo", "prioridade", "responsavel_id", "prazo", "custo_previsto", "imovel_id", "bem_id"] as const)
      if ((a[k] ?? null) !== (d[k] ?? null)) mudou[k] = { de: a[k] ?? null, para: d[k] ?? null };
    if (!Object.keys(mudou).length) return;
    await c.query(
      `UPDATE pat_manutencoes SET imovel_id=$2, bem_id=$3, titulo=$4, descricao=$5, tipo=$6, prioridade=$7, responsavel_id=$8, prazo=$9, custo_previsto=$10, atualizado_em=now() WHERE id=$1`,
      [id, d.imovel_id, d.bem_id, d.titulo, d.descricao, d.tipo, d.prioridade, d.responsavel_id, d.prazo, d.custo_previsto]);
    await historico(c, u, "manutencao", id, "editar", { alteracoes: mudou });
  });
}

/** Compras em andamento ligadas à ordem (impedem cancelar). */
async function comprasAbertas(c: PoolClient, id: string) {
  const r = await c.query<{ n: number }>(
    `SELECT (
       (SELECT COUNT(*) FROM pat_manutencao_requisicoes mr JOIN cmp_requisicoes r ON r.id = mr.requisicao_id
          WHERE mr.manutencao_id = $1 AND r.status IN ('rascunho','aguardando_aprovacao','devolvida')) +
       (SELECT COUNT(DISTINCT pe.id) FROM pat_manutencao_requisicoes mr JOIN cmp_requisicao_itens ri ON ri.requisicao_id = mr.requisicao_id
          JOIN cmp_pedido_itens pi ON pi.requisicao_item_id = ri.id JOIN cmp_pedidos pe ON pe.id = pi.pedido_id
          WHERE mr.manutencao_id = $1 AND pe.status IN ('aguardando_aprovacao','aprovado','enviado') AND pe.status_recebimento <> 'recebido')
     )::int n`, [id]);
  return r.rows[0].n;
}

export async function mudarSituacao(u: Usuario, id: string, para: SituacaoManutencao, o: { motivo?: string | null; solucao?: string | null; chave?: string | null } = {}) {
  if (!(para in SITUACOES_MANUTENCAO)) throw new ErroPatrimonio("Situação inválida.");
  return transaction(async (c) => {
    const m = await travar(c, u, id);
    if (o.chave && (await c.query("SELECT 1 FROM pat_historico WHERE chave = $1", [o.chave])).rowCount) return { repetido: true };
    if (!conduz(u, m)) throw new ErroPatrimonio("Só o responsável ou quem conduz manutenções muda a situação.");
    const x = podeMudarSituacao(m.situacao, para, { motivo: o.motivo, solucao: o.solucao, comprasAbertas: para === "cancelada" ? await comprasAbertas(c, id) : 0 });
    if (!x.ok) throw new ErroPatrimonio(x.motivo!);
    await c.query(
      `UPDATE pat_manutencoes SET situacao = $2,
         concluida_em = CASE WHEN $2 = 'concluida' THEN (now() AT TIME ZONE 'America/Sao_Paulo')::date ELSE NULL END,
         solucao = CASE WHEN $2 = 'concluida' THEN $3 ELSE solucao END,
         motivo_cancelamento = CASE WHEN $2 = 'cancelada' THEN $4 ELSE NULL END, atualizado_em = now() WHERE id = $1`,
      [id, para, o.solucao?.trim().slice(0, 4000) ?? null, para === "cancelada" ? o.motivo!.trim().slice(0, 500) : null]);
    // Bem volta a "em uso" quando a última ordem aberta dele termina (e volta a "em manutenção" se reabrir).
    if (m.bem_id) {
      if (!SITUACOES_MANUTENCAO[para].aberta) {
        const outra = await c.query("SELECT 1 FROM pat_manutencoes WHERE bem_id = $1 AND id <> $2 AND situacao IN ('aberta','em_andamento','aguardando_compra')", [m.bem_id, id]);
        if (!outra.rowCount && (await c.query("UPDATE pat_bens SET situacao = 'em_uso', atualizado_em = now() WHERE id = $1 AND situacao = 'em_manutencao' RETURNING id", [m.bem_id])).rowCount)
          await historico(c, u, "bem", m.bem_id, "em_uso", { ordem: m.numero });
      } else if ((await c.query("UPDATE pat_bens SET situacao = 'em_manutencao', atualizado_em = now() WHERE id = $1 AND situacao = 'em_uso' RETURNING id", [m.bem_id])).rowCount)
        await historico(c, u, "bem", m.bem_id, "em_manutencao", { ordem: m.numero });
    }
    await historico(c, u, "manutencao", id, "situacao", { de: m.situacao, para, motivo: o.motivo ?? null, solucao: o.solucao ?? null }, o.chave ?? null);
    return { repetido: false };
  });
}

// ---------------------------------------------------------------- requisição de compra

/** Liga uma requisição de compra à ordem (na criação da requisição pela ordem, ou depois). */
export async function vincularRequisicaoNaTransacao(c: PoolClient, u: Usuario, manutencaoId: string, requisicaoId: string) {
  const m = await travar(c, u, manutencaoId);
  if (!conduz(u, m)) throw new ErroPatrimonio("Só o responsável ou quem conduz manutenções vincula requisições a esta ordem.");
  if (!SITUACOES_MANUTENCAO[m.situacao].aberta) throw new ErroPatrimonio("Ordem concluída ou cancelada não recebe requisição.");
  const r = (await c.query<{ numero: string; entidade_id: string; status: string; solicitante_id: string }>(
    "SELECT numero, entidade_id, status, solicitante_id FROM cmp_requisicoes WHERE id = $1", [requisicaoId])).rows[0];
  if (!r || !(await entidadesPat(u)).includes(r.entidade_id)) throw new ErroPatrimonio("Requisição não encontrada.");
  if (!permite(u.perfil, "cmp.requisicoes", "ver_todas") && r.solicitante_id !== u.id) throw new ErroPatrimonio("Requisição não encontrada.");
  if (r.entidade_id !== m.entidade_id) throw new ErroPatrimonio("A requisição é de outra entidade.");
  if (r.status === "cancelada" || r.status === "recusada") throw new ErroPatrimonio("Requisição cancelada ou recusada não entra na manutenção.");
  const ja = (await c.query<{ manutencao_id: string }>("SELECT manutencao_id FROM pat_manutencao_requisicoes WHERE requisicao_id = $1", [requisicaoId])).rows[0];
  if (ja) {
    if (ja.manutencao_id === manutencaoId) return;
    throw new ErroPatrimonio(`A requisição ${r.numero} já está em outra ordem de manutenção.`);
  }
  await c.query("INSERT INTO pat_manutencao_requisicoes (manutencao_id, requisicao_id, vinculado_por) VALUES ($1,$2,$3)", [manutencaoId, requisicaoId, u.id]);
  await historico(c, u, "manutencao", manutencaoId, "requisicao_vinculada", { requisicao: r.numero });
  if (m.situacao === "aberta" || m.situacao === "em_andamento") {
    await c.query("UPDATE pat_manutencoes SET situacao = 'aguardando_compra', atualizado_em = now() WHERE id = $1", [manutencaoId]);
    await historico(c, u, "manutencao", manutencaoId, "situacao", { de: m.situacao, para: "aguardando_compra", motivo: `Requisição ${r.numero}` });
  }
}
export const vincularRequisicao = (u: Usuario, manutencaoId: string, requisicaoId: string) =>
  transaction((c) => vincularRequisicaoNaTransacao(c, u, manutencaoId, requisicaoId));

export async function desvincularRequisicao(u: Usuario, manutencaoId: string, requisicaoId: string) {
  await transaction(async (c) => {
    const m = await travar(c, u, manutencaoId);
    if (!conduz(u, m)) throw new ErroPatrimonio("Só o responsável ou quem conduz manutenções altera os vínculos.");
    const r = (await c.query<{ numero: string; com_pedido: boolean }>(
      `SELECT r.numero, EXISTS (SELECT 1 FROM cmp_requisicao_itens ri JOIN cmp_pedido_itens pi ON pi.requisicao_item_id = ri.id JOIN cmp_pedidos pe ON pe.id = pi.pedido_id
                                WHERE ri.requisicao_id = r.id AND pe.status NOT IN ('cancelado','recusado')) com_pedido
       FROM pat_manutencao_requisicoes mr JOIN cmp_requisicoes r ON r.id = mr.requisicao_id WHERE mr.manutencao_id = $1 AND mr.requisicao_id = $2`, [manutencaoId, requisicaoId])).rows[0];
    if (!r) throw new ErroPatrimonio("Vínculo não encontrado.");
    if (r.com_pedido) throw new ErroPatrimonio(`A requisição ${r.numero} já tem pedido de compra: o custo dela pertence a esta ordem.`);
    await c.query("DELETE FROM pat_manutencao_requisicoes WHERE manutencao_id = $1 AND requisicao_id = $2", [manutencaoId, requisicaoId]);
    await historico(c, u, "manutencao", manutencaoId, "requisicao_desvinculada", { requisicao: r.numero });
  });
}

// ---------------------------------------------------------------- leitura

export type LinhaManutencao = {
  id: string; numero: string; titulo: string; tipo: string; prioridade: string; situacao: SituacaoManutencao; prazo: string; responsavel_id: string; responsavel: string;
  local: string | null; imovel_id: string | null; bem_id: string | null; custo_previsto: number; requisicoes: number; atrasada: boolean; criado_em: string;
};
export async function listarManutencoes(u: Usuario, f: { situacao?: string | null; minhas?: boolean; atrasadas?: boolean; q?: string | null; imovel?: string | null } = {}) {
  const ents = await entidadesPat(u);
  if (!ents.length) return [];
  const p: unknown[] = [ents];
  const w = ["m.entidade_id = ANY($1::uuid[])"];
  const add = (sql: string, v: unknown) => { p.push(v); w.push(sql.replaceAll("?", `$${p.length}`)); };
  if (f.situacao === "abertas" || !f.situacao) w.push("m.situacao IN ('aberta','em_andamento','aguardando_compra')");
  else if (/^[a-z_]+$/.test(f.situacao) && f.situacao !== "todas") add("m.situacao = ?", f.situacao);
  if (f.minhas) add("m.responsavel_id = ?", u.id);
  if (f.atrasadas) w.push("m.prazo < (now() AT TIME ZONE 'America/Sao_Paulo')::date AND m.situacao IN ('aberta','em_andamento','aguardando_compra')");
  if (f.imovel && UUID.test(f.imovel)) add("(x.id = ? OR x.imovel_pai_id = ?)", f.imovel);
  if (f.q?.trim()) add("(m.numero ILIKE ? OR m.titulo ILIKE ? OR COALESCE(x.nome,'') ILIKE ? OR COALESCE(b.descricao,'') ILIKE ?)", like(f.q));
  const h = hoje();
  const l = await query<Omit<LinhaManutencao, "atrasada">>(
    `SELECT m.id, m.numero, m.titulo, m.tipo, m.prioridade, m.situacao, to_char(m.prazo,'YYYY-MM-DD') prazo, m.responsavel_id, us.nome responsavel,
            CONCAT_WS(' · ', CASE WHEN px.id IS NULL THEN x.nome ELSE px.nome || ' > ' || x.nome END, b.descricao) local, m.imovel_id, m.bem_id,
            m.custo_previsto::float custo_previsto, (SELECT COUNT(*) FROM pat_manutencao_requisicoes mr WHERE mr.manutencao_id = m.id)::int requisicoes,
            to_char(m.criado_em AT TIME ZONE 'America/Sao_Paulo','YYYY-MM-DD') criado_em
     FROM pat_manutencoes m JOIN usuarios us ON us.id = m.responsavel_id LEFT JOIN pat_imoveis x ON x.id = m.imovel_id LEFT JOIN pat_imoveis px ON px.id = x.imovel_pai_id
     LEFT JOIN pat_bens b ON b.id = m.bem_id WHERE ${w.join(" AND ")}
     ORDER BY m.situacao IN ('concluida','cancelada'), CASE m.prioridade WHEN 'urgente' THEN 0 WHEN 'alta' THEN 1 WHEN 'normal' THEN 2 ELSE 3 END, m.prazo, m.numero LIMIT 1000`, p);
  return l.map((m) => ({ ...m, atrasada: atrasada(m.situacao, m.prazo, h) }));
}

export type LinhaOrigem = LinhaCusto & {
  pedido_id: string; pedido: string; requisicao: string; item: string; recebimento: string | null; recebimento_data: string | null;
  documento: string | null; titulo_id: string | null; titulo: string | null;
};
export async function custoDaManutencao(c: { query: PoolClient["query"] } | null, id: string): Promise<LinhaOrigem[]> {
  const sql = `
    SELECT pi.id pedido_item_id, pe.id pedido_id, pe.numero pedido, pe.status pedido_status, rq.numero requisicao, pi.descricao item,
           pi.quantidade::float qtd_pedido, pi.valor_total::float valor_item_pedido,
           r.numero recebimento, to_char(r.data_recebimento,'YYYY-MM-DD') recebimento_data, ri.quantidade::float qtd_recebida,
           CASE WHEN df.id IS NULL THEN NULL ELSE upper(df.tipo) || ' ' || df.numero || CASE WHEN df.serie <> '' THEN '/' || df.serie ELSE '' END END documento,
           df.titulo_situacao, t.id titulo_id, t.numero titulo, (CASE WHEN df.estado IN ('conferido','fechado') THEN df.valor_total ELSE t.valor_total END)::float titulo_valor, t.cancelado_em IS NOT NULL titulo_cancelado,
           (SELECT COALESCE(SUM(b.valor),0) FROM fin_baixas b JOIN fin_parcelas fp ON fp.id = b.parcela_id WHERE (fp.titulo_id=t.id OR fp.titulo_id IN(SELECT titulo_id FROM fin_retencoes WHERE documento_id=df.id)) AND b.estornada_em IS NULL)::float titulo_baixado
    FROM pat_manutencao_requisicoes mr JOIN cmp_requisicoes rq ON rq.id = mr.requisicao_id
    JOIN cmp_requisicao_itens rqi ON rqi.requisicao_id = mr.requisicao_id
    JOIN cmp_pedido_itens pi ON pi.requisicao_item_id = rqi.id JOIN cmp_pedidos pe ON pe.id = pi.pedido_id
    LEFT JOIN (cmp_recebimento_itens ri JOIN cmp_recebimentos r ON r.id = ri.recebimento_id AND r.status = 'confirmado') ON ri.pedido_item_id = pi.id
    LEFT JOIN fin_documentos_fiscais df ON df.id = r.documento_fiscal_id LEFT JOIN fin_titulos t ON t.id = df.titulo_id
    WHERE mr.manutencao_id = $1 ORDER BY pe.numero, pi.ordem, r.numero`;
  return c ? (await c.query<LinhaOrigem>(sql, [id])).rows : query<LinhaOrigem>(sql, [id]);
}

export async function obterManutencao(u: Usuario, id: string) {
  if (!UUID.test(id)) return null;
  const ents = await entidadesPat(u);
  const m = await one<{
    id: string; numero: string; entidade_id: string; imovel_id: string | null; imovel: string | null; bem_id: string | null; bem: string | null; titulo: string; descricao: string | null;
    tipo: string; prioridade: string; responsavel_id: string; responsavel: string; situacao: SituacaoManutencao; prazo: string; custo_previsto: number; solucao: string | null;
    concluida_em: string | null; motivo_cancelamento: string | null; criado_por: string | null; criado_em: string;
  }>(
    `SELECT m.id, m.numero, m.entidade_id, m.imovel_id, CASE WHEN px.id IS NULL THEN x.nome ELSE px.nome || ' > ' || x.nome END imovel, m.bem_id,
            b.codigo || ' · ' || b.descricao bem, m.titulo, m.descricao, m.tipo, m.prioridade, m.responsavel_id, us.nome responsavel, m.situacao,
            to_char(m.prazo,'YYYY-MM-DD') prazo, m.custo_previsto::float custo_previsto, m.solucao, to_char(m.concluida_em,'YYYY-MM-DD') concluida_em, m.motivo_cancelamento,
            cr.nome criado_por, to_char(m.criado_em AT TIME ZONE 'America/Sao_Paulo','DD/MM/YYYY HH24:MI') criado_em
     FROM pat_manutencoes m JOIN usuarios us ON us.id = m.responsavel_id LEFT JOIN usuarios cr ON cr.id = m.criado_por
     LEFT JOIN pat_imoveis x ON x.id = m.imovel_id LEFT JOIN pat_imoveis px ON px.id = x.imovel_pai_id LEFT JOIN pat_bens b ON b.id = m.bem_id
     WHERE m.id = $1 AND m.entidade_id = ANY($2::uuid[])`, [id, ents]);
  if (!m) return null;
  const [requisicoes, origem, hist] = await Promise.all([
    query<{ id: string; numero: string; status: StatusRequisicao; valor: number; solicitante: string; com_pedido: boolean }>(
      `SELECT r.id, r.numero, r.status, r.valor_compra_estimado::float valor, us.nome solicitante,
              EXISTS (SELECT 1 FROM cmp_requisicao_itens ri JOIN cmp_pedido_itens pi ON pi.requisicao_item_id = ri.id JOIN cmp_pedidos pe ON pe.id = pi.pedido_id
                      WHERE ri.requisicao_id = r.id AND pe.status NOT IN ('cancelado','recusado')) com_pedido
       FROM pat_manutencao_requisicoes mr JOIN cmp_requisicoes r ON r.id = mr.requisicao_id JOIN usuarios us ON us.id = r.solicitante_id
       WHERE mr.manutencao_id = $1 ORDER BY r.numero`, [id]),
    custoDaManutencao(null, id),
    lerHistorico("manutencao", id),
  ]);
  const ed = conduz(u, m);
  const vinculaveis = ed && SITUACOES_MANUTENCAO[m.situacao].aberta
    ? await query<{ id: string; numero: string; status: string; justificativa: string }>(
      `SELECT r.id, r.numero, r.status, left(r.justificativa, 80) justificativa FROM cmp_requisicoes r
       WHERE r.entidade_id = $1 AND r.status NOT IN ('cancelada','recusada') AND NOT EXISTS (SELECT 1 FROM pat_manutencao_requisicoes mr WHERE mr.requisicao_id = r.id)
         AND ($2 OR r.solicitante_id = $3) ORDER BY r.numero DESC LIMIT 100`, [m.entidade_id, permite(u.perfil, "cmp.requisicoes", "ver_todas"), u.id])
    : [];
  return {
    ...m, requisicoes, origem, custo: apurarCusto(m.custo_previsto, origem), historico: hist, vinculaveis,
    atrasada: atrasada(m.situacao, m.prazo, hoje()), pode_conduzir: ed, pode_trocar_responsavel: pode(u, "manutencao"),
    pode_requisitar: ed && permite(u.perfil, "cmp.requisicoes", "solicitar"),
  };
}

export async function opcoesManutencao(u: Usuario) {
  const ents = await entidadesPat(u);
  const [locais, bens, usuarios] = await Promise.all([
    query<{ id: string; nome: string }>(
      `SELECT i.id, CASE WHEN p.id IS NULL THEN i.codigo || ' · ' || i.nome ELSE i.codigo || ' · ' || p.nome || ' > ' || i.nome END nome
       FROM pat_imoveis i LEFT JOIN pat_imoveis p ON p.id = i.imovel_pai_id WHERE i.entidade_id = ANY($1::uuid[]) AND i.situacao <> 'desativado'
       ORDER BY COALESCE(p.nome, i.nome), i.imovel_pai_id NULLS FIRST, i.nome`, [ents]),
    query<{ id: string; nome: string; imovel_id: string | null }>(
      "SELECT id, codigo || ' · ' || descricao nome, imovel_id FROM pat_bens WHERE situacao <> 'baixado' AND entidade_id = ANY($1::uuid[]) ORDER BY descricao", [ents]),
    query<{ id: string; nome: string }>("SELECT id, nome FROM usuarios WHERE ativo ORDER BY nome"),
  ]);
  return { locais, bens, usuarios };
}

/** Para a requisição criada a partir da ordem: dados mínimos e a checagem de que o usuário conduz a ordem. */
export async function manutencaoParaRequisicao(u: Usuario, id: string) {
  const m = await obterManutencao(u, id);
  if (!m || !m.pode_requisitar || !SITUACOES_MANUTENCAO[m.situacao].aberta) return null;
  return { id: m.id, numero: m.numero, titulo: m.titulo, local: m.imovel ?? m.bem, prazo: m.prazo };
}
