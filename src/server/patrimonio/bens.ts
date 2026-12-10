import "server-only";
import type { PoolClient } from "pg";
import { z } from "zod";
import { one, query, transaction } from "../db";
import type { Usuario } from "../auth";
import { proximoCodigo } from "../numeracao";
import { ErroPatrimonio, UUID, entidadesPat, exigir, hoje, historico, lerHistorico, like, pode } from "./comum";
import { atrasada, type SituacaoManutencao } from "@/lib/patrimonio/regras";

const opc = (max: number) => z.string().trim().max(max).optional().nullable().transform((v) => v || null);
const idOpc = z.string().uuid().optional().nullable().or(z.literal("")).transform((v) => v || null);
export const BemEntrada = z.object({
  entidade_id: z.string().uuid("Escolha a entidade."),
  descricao: z.string().trim().min(2, "Descreva o bem.").max(200),
  categoria: z.enum(["mobiliario", "academia", "eletronico", "informatica", "veiculo", "campo", "cozinha", "medico", "outro"]),
  plaqueta: z.string().trim().toUpperCase().optional().nullable().transform((v) => v || null).refine((v) => !v || /^[0-9A-Z./-]{1,30}$/.test(v), "Plaqueta: letras, números, ponto, barra ou hífen."),
  marca: opc(80), modelo: opc(80), numero_serie: opc(80),
  imovel_id: idOpc,
  responsavel_id: idOpc,
  data_aquisicao: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable().or(z.literal("")).transform((v) => v || null),
  valor_aquisicao: z.union([z.literal(""), z.null(), z.undefined(), z.coerce.number().min(0).max(999_999_999)]).optional().transform((v) => (typeof v === "number" ? v : null)),
  situacao: z.enum(["em_uso", "em_manutencao", "guardado"]).default("em_uso"),
  observacoes: opc(2000),
  chave_envio: z.string().uuid(),
});
export type BemEntrada = z.infer<typeof BemEntrada>;

async function conferirLocal(c: PoolClient, u: Usuario, entidadeId: string, imovelId: string | null) {
  const ents = await entidadesPat(u);
  if (!ents.includes(entidadeId)) throw new ErroPatrimonio("Entidade fora do seu acesso.");
  if (!imovelId) return;
  const im = (await c.query<{ entidade_id: string; situacao: string }>("SELECT entidade_id, situacao FROM pat_imoveis WHERE id = $1", [imovelId])).rows[0];
  if (!im || !ents.includes(im.entidade_id)) throw new ErroPatrimonio("Imóvel ou espaço não encontrado.");
  if (im.situacao === "desativado") throw new ErroPatrimonio("Imóvel desativado não recebe bens.");
  if (im.entidade_id !== entidadeId) throw new ErroPatrimonio("O bem e o imóvel precisam ser da mesma entidade.");
}

export async function criarBem(u: Usuario, d: BemEntrada) {
  exigir(u, "cadastrar");
  return transaction(async (c) => {
    const ja = (await c.query<{ id: string }>("SELECT id FROM pat_bens WHERE chave_envio = $1", [d.chave_envio])).rows[0];
    if (ja) return ja.id;
    await conferirLocal(c, u, d.entidade_id, d.imovel_id);
    if (d.plaqueta && (await c.query("SELECT 1 FROM pat_bens WHERE plaqueta = $1", [d.plaqueta])).rowCount) throw new ErroPatrimonio(`A plaqueta ${d.plaqueta} já está em outro bem.`);
    const codigo = await proximoCodigo(c, "BP");
    const r = await c.query<{ id: string }>(
      `INSERT INTO pat_bens (codigo, plaqueta, entidade_id, descricao, categoria, marca, modelo, numero_serie, imovel_id, responsavel_id, data_aquisicao, valor_aquisicao,
         situacao, observacoes, chave_envio, criado_por) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) RETURNING id`,
      [codigo, d.plaqueta, d.entidade_id, d.descricao, d.categoria, d.marca, d.modelo, d.numero_serie, d.imovel_id, d.responsavel_id, d.data_aquisicao, d.valor_aquisicao,
        d.situacao, d.observacoes, d.chave_envio, u.id]);
    if (d.imovel_id) await c.query("INSERT INTO pat_bem_movimentos (bem_id, de_imovel_id, para_imovel_id, motivo, usuario_id) VALUES ($1, NULL, $2, 'Cadastro', $3)", [r.rows[0].id, d.imovel_id, u.id]);
    await historico(c, u, "bem", r.rows[0].id, "criar", { codigo, descricao: d.descricao });
    return r.rows[0].id;
  });
}

const CAMPOS = ["descricao", "categoria", "plaqueta", "marca", "modelo", "numero_serie", "responsavel_id", "data_aquisicao", "valor_aquisicao", "situacao", "observacoes"] as const;
/** Altera dados do bem. O local muda só pela transferência (fica no histórico de movimentos). */
export async function atualizarBem(u: Usuario, id: string, d: BemEntrada) {
  exigir(u, "cadastrar");
  await transaction(async (c) => {
    const a = (await c.query("SELECT *, to_char(data_aquisicao,'YYYY-MM-DD') data_aquisicao, valor_aquisicao::float valor_aquisicao FROM pat_bens WHERE id = $1 FOR UPDATE", [id])).rows[0];
    if (!a || !(await entidadesPat(u)).includes(a.entidade_id)) throw new ErroPatrimonio("Bem não encontrado.");
    if (a.situacao === "baixado") throw new ErroPatrimonio("Bem baixado não é alterado.");
    if (d.plaqueta && (await c.query("SELECT 1 FROM pat_bens WHERE plaqueta = $1 AND id <> $2", [d.plaqueta, id])).rowCount) throw new ErroPatrimonio(`A plaqueta ${d.plaqueta} já está em outro bem.`);
    const mudou: Record<string, { de: unknown; para: unknown }> = {};
    for (const k of CAMPOS) if ((a[k] ?? null) !== (d[k] ?? null)) mudou[k] = { de: a[k] ?? null, para: d[k] ?? null };
    if (!Object.keys(mudou).length) return;
    await c.query(
      `UPDATE pat_bens SET descricao=$2, categoria=$3, plaqueta=$4, marca=$5, modelo=$6, numero_serie=$7, responsavel_id=$8, data_aquisicao=$9, valor_aquisicao=$10,
         situacao=$11, observacoes=$12, atualizado_em=now() WHERE id=$1`,
      [id, d.descricao, d.categoria, d.plaqueta, d.marca, d.modelo, d.numero_serie, d.responsavel_id, d.data_aquisicao, d.valor_aquisicao, d.situacao, d.observacoes]);
    await historico(c, u, "bem", id, "editar", { alteracoes: mudou });
  });
}

/** Transfere o bem para outro imóvel ou espaço. A mesma confirmação reenviada (chave) não duplica. */
export async function transferirBem(u: Usuario, id: string, paraImovelId: string | null, motivo: string | null, chave: string | null) {
  exigir(u, "cadastrar");
  await transaction(async (c) => {
    const b = (await c.query<{ entidade_id: string; imovel_id: string | null; situacao: string; codigo: string }>("SELECT entidade_id, imovel_id, situacao, codigo FROM pat_bens WHERE id = $1 FOR UPDATE", [id])).rows[0];
    if (!b || !(await entidadesPat(u)).includes(b.entidade_id)) throw new ErroPatrimonio("Bem não encontrado.");
    if (chave && (await c.query("SELECT 1 FROM pat_bem_movimentos WHERE chave = $1", [chave])).rowCount) return;
    if (b.situacao === "baixado") throw new ErroPatrimonio("Bem baixado não é transferido.");
    if ((b.imovel_id ?? null) === (paraImovelId ?? null)) throw new ErroPatrimonio("O bem já está neste local.");
    await conferirLocal(c, u, b.entidade_id, paraImovelId);
    await c.query("UPDATE pat_bens SET imovel_id = $2, atualizado_em = now() WHERE id = $1", [id, paraImovelId]);
    await c.query("INSERT INTO pat_bem_movimentos (bem_id, de_imovel_id, para_imovel_id, motivo, chave, usuario_id) VALUES ($1,$2,$3,$4,$5,$6)",
      [id, b.imovel_id, paraImovelId, motivo?.slice(0, 500) ?? null, chave, u.id]);
    await historico(c, u, "bem", id, "transferir", { de: b.imovel_id, para: paraImovelId, motivo });
  });
}

export async function baixarBem(u: Usuario, id: string, motivo: string) {
  exigir(u, "cadastrar");
  if (motivo.trim().length < 5) throw new ErroPatrimonio("Explique o motivo da baixa (venda, descarte, doação, perda...).");
  await transaction(async (c) => {
    const b = (await c.query<{ entidade_id: string; situacao: string }>("SELECT entidade_id, situacao FROM pat_bens WHERE id = $1 FOR UPDATE", [id])).rows[0];
    if (!b || !(await entidadesPat(u)).includes(b.entidade_id)) throw new ErroPatrimonio("Bem não encontrado.");
    if (b.situacao === "baixado") return;
    const om = await c.query<{ numero: string }>("SELECT numero FROM pat_manutencoes WHERE bem_id = $1 AND situacao IN ('aberta','em_andamento','aguardando_compra')", [id]);
    if (om.rowCount) throw new ErroPatrimonio(`Há manutenção aberta para este bem (${om.rows[0].numero}). Conclua ou cancele antes.`);
    await c.query("UPDATE pat_bens SET situacao = 'baixado', motivo_baixa = $2, atualizado_em = now() WHERE id = $1", [id, motivo.trim().slice(0, 500)]);
    await historico(c, u, "bem", id, "baixar", { motivo: motivo.trim() });
  });
}

export type LinhaBem = {
  id: string; codigo: string; plaqueta: string | null; descricao: string; categoria: string; situacao: string; local_id: string | null; local: string | null;
  responsavel: string | null; valor_aquisicao: number | null; data_aquisicao: string | null; entidade: string;
};
export async function listarBens(u: Usuario, f: { q?: string | null; categoria?: string | null; situacao?: string | null; imovel?: string | null } = {}) {
  const ents = await entidadesPat(u);
  if (!ents.length) return [];
  const p: unknown[] = [ents];
  const w = ["b.entidade_id = ANY($1::uuid[])"];
  const add = (sql: string, v: unknown) => { p.push(v); w.push(sql.replaceAll("?", `$${p.length}`)); };
  if (f.situacao && /^[a-z_]+$/.test(f.situacao)) add("b.situacao = ?", f.situacao); else w.push("b.situacao <> 'baixado'");
  if (f.categoria && /^[a-z_]+$/.test(f.categoria)) add("b.categoria = ?", f.categoria);
  if (f.imovel === "sem") w.push("b.imovel_id IS NULL");
  else if (f.imovel && UUID.test(f.imovel)) add("(x.id = ? OR x.imovel_pai_id = ?)", f.imovel);
  if (f.q?.trim()) add("(b.descricao ILIKE ? OR b.codigo ILIKE ? OR COALESCE(b.plaqueta,'') ILIKE ? OR COALESCE(b.numero_serie,'') ILIKE ?)", like(f.q));
  return query<LinhaBem>(
    `SELECT b.id, b.codigo, b.plaqueta, b.descricao, b.categoria, b.situacao, x.id local_id,
            CASE WHEN px.id IS NULL THEN x.nome ELSE px.nome || ' > ' || x.nome END local, us.nome responsavel, b.valor_aquisicao::float valor_aquisicao,
            to_char(b.data_aquisicao,'YYYY-MM-DD') data_aquisicao, e.nome_curto entidade
     FROM pat_bens b JOIN entidades e ON e.id = b.entidade_id LEFT JOIN pat_imoveis x ON x.id = b.imovel_id LEFT JOIN pat_imoveis px ON px.id = x.imovel_pai_id
     LEFT JOIN usuarios us ON us.id = b.responsavel_id WHERE ${w.join(" AND ")} ORDER BY b.descricao, b.codigo LIMIT 2000`, p);
}

export async function obterBem(u: Usuario, id: string) {
  if (!UUID.test(id)) return null;
  const ents = await entidadesPat(u);
  const b = await one<{
    id: string; codigo: string; plaqueta: string | null; entidade_id: string; entidade: string; descricao: string; categoria: string; marca: string | null; modelo: string | null;
    numero_serie: string | null; imovel_id: string | null; local: string | null; responsavel_id: string | null; responsavel: string | null; data_aquisicao: string | null;
    valor_aquisicao: number | null; situacao: string; motivo_baixa: string | null; observacoes: string | null;
  }>(
    `SELECT b.id, b.codigo, b.plaqueta, b.entidade_id, e.nome_curto entidade, b.descricao, b.categoria, b.marca, b.modelo, b.numero_serie, b.imovel_id,
            CASE WHEN px.id IS NULL THEN x.nome ELSE px.nome || ' > ' || x.nome END local, b.responsavel_id, us.nome responsavel,
            to_char(b.data_aquisicao,'YYYY-MM-DD') data_aquisicao, b.valor_aquisicao::float valor_aquisicao, b.situacao, b.motivo_baixa, b.observacoes
     FROM pat_bens b JOIN entidades e ON e.id = b.entidade_id LEFT JOIN pat_imoveis x ON x.id = b.imovel_id LEFT JOIN pat_imoveis px ON px.id = x.imovel_pai_id
     LEFT JOIN usuarios us ON us.id = b.responsavel_id WHERE b.id = $1 AND b.entidade_id = ANY($2::uuid[])`, [id, ents]);
  if (!b) return null;
  const h = hoje();
  const [movimentos, manutencoes, hist] = await Promise.all([
    query<{ de: string | null; para: string | null; motivo: string | null; usuario: string | null; quando: string }>(
      `SELECT d.nome de, p.nome para, m.motivo, us.nome usuario, to_char(m.criado_em AT TIME ZONE 'America/Sao_Paulo','DD/MM/YYYY HH24:MI') quando
       FROM pat_bem_movimentos m LEFT JOIN pat_imoveis d ON d.id = m.de_imovel_id LEFT JOIN pat_imoveis p ON p.id = m.para_imovel_id LEFT JOIN usuarios us ON us.id = m.usuario_id
       WHERE m.bem_id = $1 ORDER BY m.id DESC`, [id]),
    query<{ id: string; numero: string; titulo: string; situacao: SituacaoManutencao; prazo: string }>(
      "SELECT id, numero, titulo, situacao, to_char(prazo,'YYYY-MM-DD') prazo FROM pat_manutencoes WHERE bem_id = $1 ORDER BY criado_em DESC", [id]),
    lerHistorico("bem", id),
  ]);
  return { ...b, movimentos, manutencoes: manutencoes.map((m) => ({ ...m, atrasada: atrasada(m.situacao, m.prazo, h) })), historico: hist,
    pode_cadastrar: pode(u, "cadastrar"), pode_manutencao: pode(u, "manutencao") };
}
