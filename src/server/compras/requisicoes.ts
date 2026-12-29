import "server-only";
import {checarAnexoRequisicao,Falha} from "../fiscal/arquivos";
import { vincularRequisicaoNaTransacao } from "../patrimonio/manutencoes";
import { ErroPatrimonio } from "../patrimonio/comum";
import type { PoolClient } from "pg";
import { z } from "zod";
import { one, query, transaction } from "../db";
import type { Usuario } from "../auth";
import { idsEntidades } from "../entidades";
import { proximoNumero } from "../numeracao";
import { concluirSeAtendida, disponivelTravado } from "../estoque";
import { hojeBR } from "@/lib/periodo";
import { permite } from "@/lib/permissoes";
import {
  alcadaCobre, dividirAtendimento, mil, podeExecutar, proximaAcao, validarItens, valorCompra,
  type AcaoRequisicao, type Alcada, type Prioridade, type StatusRequisicao,
} from "@/lib/compras/requisicoes";

export class ErroCompras extends Error {}

const exigirSolicitar = (u: Usuario) => {
  if (!permite(u.perfil, "cmp.requisicoes", "solicitar")) throw new ErroCompras("Seu perfil não pode pedir compras.");
};
const veTodas = (u: Usuario) => permite(u.perfil, "cmp.requisicoes", "ver_todas");

/** Alçadas cadastradas; com documento, só as que valem para ele (requisição ou pedido). */
export const alcadasAtivas = (documento?: "requisicao" | "pedido") =>
  query<Alcada & { id: string; nome: string; usuario: string | null; centro: string | null; documentos: string[] }>(
    `SELECT a.id, a.nome, a.perfil, a.usuario_id, u.nome usuario, a.valor_maximo::float valor_maximo, a.centro_custo_id, c.nome centro, a.ativo, a.documentos
     FROM cmp_alcadas a LEFT JOIN usuarios u ON u.id = a.usuario_id LEFT JOIN centros_custo c ON c.id = a.centro_custo_id
     WHERE ($1::text IS NULL OR $1 = ANY(a.documentos))
     ORDER BY a.ativo DESC, a.valor_maximo NULLS LAST, a.nome`,
    [documento ?? null],
  );

/** O usuário tem alguma alçada ativa (decide se vê a aba "Para aprovar"). */
export async function eAprovador(u: Usuario, documento: "requisicao" | "pedido" = "requisicao") {
  if(["executivo","fisioterapia","vice","tesouraria","auxiliar","supervisor","pagamentos"].includes(u.perfil))return false;
  const a = await alcadasAtivas(documento);
  return a.some((x) => x.ativo && (x.usuario_id === u.id || x.perfil === u.perfil));
}

async function historico(c: PoolClient, u: Usuario, req: string, acao: string, de: string | null, para: string | null, motivo: string | null, detalhes: object = {}) {
  await c.query(
    "INSERT INTO cmp_requisicao_historico (requisicao_id, acao, de_status, para_status, motivo, detalhes, usuario_id) VALUES ($1,$2,$3,$4,$5,$6,$7)",
    [req, acao, de, para, motivo, JSON.stringify(detalhes), u.id],
  );
  await c.query("INSERT INTO auditoria (usuario_id, acao, alvo, detalhes) VALUES ($1, $2, (SELECT numero FROM cmp_requisicoes WHERE id = $3), $4)",
    [u.id, `requisicao.${acao}`, req, JSON.stringify({ de, para, motivo, ...detalhes })]);
}

// ---------------------------------------------------------------- lista

export type Escopo = "minhas" | "aprovar" | "todas";
export type LinhaRequisicao = {
  id: string; numero: string; solicitante_id: string; solicitante: string; area: string; entidade: string; data_necessidade: string; prioridade: Prioridade;
  status: StatusRequisicao; valor: number; itens: number; criado_em: string; centros: string[]; compra_pendente: boolean; entrega_pendente: boolean;
  proxima: string; pode_aprovar: boolean;
};

export async function listarRequisicoes(u: Usuario, f: { escopo?: Escopo; status?: string | null; prioridade?: string | null; area?: string | null; q?: string | null; de?: string | null; ate?: string | null }) {
  exigirSolicitar(u);
  const ents = await idsEntidades(u);
  if (!ents.length) return [];
  const p: unknown[] = [ents];
  const w = ["r.entidade_id = ANY($1::uuid[])"];
  const add = (sql: string, v: unknown) => { p.push(v); w.push(sql.replaceAll("?", `$${p.length}`)); };
  const escopo = f.escopo ?? "minhas";
  if (escopo === "minhas") add("r.solicitante_id = ?", u.id);
  else if (escopo === "aprovar") { w.push("r.status = 'aguardando_aprovacao'"); add("r.solicitante_id <> ?", u.id); }
  else if (!veTodas(u)) add("(r.solicitante_id = ? OR r.aprovador_id = ?)", u.id);
  if (f.status && /^[a-z_]+$/.test(f.status)) add("r.status = ?", f.status);
  if (f.prioridade && /^[a-z]+$/.test(f.prioridade)) add("r.prioridade = ?", f.prioridade);
  if (f.area && /^[0-9a-f-]{36}$/i.test(f.area)) add("r.area_id = ?", f.area);
  if (f.de && /^\d{4}-\d{2}-\d{2}$/.test(f.de)) add("r.data_necessidade >= ?", f.de);
  if (f.ate && /^\d{4}-\d{2}-\d{2}$/.test(f.ate)) add("r.data_necessidade <= ?", f.ate);
  if (f.q?.trim()) add("(r.numero ILIKE ? OR r.justificativa ILIKE ? OR EXISTS (SELECT 1 FROM cmp_requisicao_itens x WHERE x.requisicao_id = r.id AND x.descricao ILIKE ?))",
    `%${f.q.trim().replace(/[%_\\]/g, (c) => "\\" + c)}%`);
  const linhas = await query<Omit<LinhaRequisicao, "proxima" | "pode_aprovar">>(
    `SELECT r.id, r.numero, r.solicitante_id, us.nome solicitante, cc.nome area, e.nome_curto entidade, to_char(r.data_necessidade, 'YYYY-MM-DD') data_necessidade,
            r.prioridade, r.status, r.valor_compra_estimado::float valor, to_char(r.criado_em AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM-DD') criado_em,
            (SELECT COUNT(*) FROM cmp_requisicao_itens x WHERE x.requisicao_id = r.id)::int itens,
            COALESCE((SELECT array_agg(DISTINCT x.centro_custo_id::text) FROM cmp_requisicao_itens x WHERE x.requisicao_id = r.id), '{}') centros,
            EXISTS (SELECT 1 FROM cmp_requisicao_itens x WHERE x.requisicao_id = r.id AND x.qtd_compra > 0 AND x.status_compra IN ('pendente','em_cotacao')) compra_pendente,
            EXISTS (SELECT 1 FROM est_reservas rs JOIN cmp_requisicao_itens x ON x.id = rs.requisicao_item_id WHERE x.requisicao_id = r.id AND rs.status = 'ativa') entrega_pendente
     FROM cmp_requisicoes r JOIN usuarios us ON us.id = r.solicitante_id JOIN centros_custo cc ON cc.id = r.area_id JOIN entidades e ON e.id = r.entidade_id
     WHERE ${w.join(" AND ")}
     ORDER BY CASE r.prioridade WHEN 'urgente' THEN 0 WHEN 'alta' THEN 1 WHEN 'normal' THEN 2 ELSE 3 END, r.data_necessidade, r.numero DESC LIMIT 1000`,
    p,
  );
  const alcadas = await alcadasAtivas("requisicao");
  const out = linhas.map((l) => ({
    ...l,
    proxima: proximaAcao(l),
    pode_aprovar: l.status === "aguardando_aprovacao" && podeExecutar("aprovar", u, { status: l.status, solicitante_id: l.solicitante_id, valor: l.valor, centros: l.centros }, alcadas).ok,
  }));
  // "Para aprovar" mostra só o que a alçada do usuário cobre.
  return escopo === "aprovar" ? out.filter((l) => l.pode_aprovar) : out;
}

// ---------------------------------------------------------------- detalhe

export type ItemReq = {
  id: string; ordem: number; item_id: string | null; codigo: string | null; descricao: string; unidade: string; quantidade: number; valor_unitario_estimado: number | null;
  centro_custo_id: string; centro: string; justificativa: string | null; data_necessidade: string | null; local_atendimento_id: string | null; local: string | null;
  qtd_estoque: number; qtd_compra: number; status_compra: string | null; reserva_status: string | null; recebido_por: string | null; entregue_em: string | null;
};
export type Requisicao = {destino:string|null;vinculo:string|null;fonte_id:string|null;rubrica_id:string|null;
  id: string; numero: string; entidade_id: string; entidade: string; solicitante_id: string; solicitante: string; area_id: string; area: string;
  data_necessidade: string; prioridade: Prioridade; justificativa: string; status: StatusRequisicao; valor: number; criado_em: string; enviada_em: string | null;
  aprovador: string | null; decidida_em: string | null; itens: ItemReq[];
  historico: { acao: string; de_status: string | null; para_status: string | null; motivo: string | null; detalhes: Record<string, unknown>; usuario: string | null; quando: string }[];
  anexos: { id: string; nome: string; tamanho: number; quando: string; usuario: string | null }[];
  pode: Record<AcaoRequisicao, boolean>; motivo_bloqueio: Partial<Record<AcaoRequisicao, string>>;
};

/**
 * Uma requisição, se o usuário pode vê-la: é dele, ele decide (alçada) ou já decidiu,
 * ou o perfil acompanha todas (Compras, Almoxarifado, presidência). Fora disso: null (404).
 */
export async function obterRequisicao(u: Usuario, id: string): Promise<Requisicao | null> {
  if (!permite(u.perfil, "cmp.requisicoes", "solicitar") || !/^[0-9a-f-]{36}$/i.test(id)) return null;
  const ents = await idsEntidades(u);
  const r = await one<Omit<Requisicao, "itens" | "historico" | "anexos" | "pode" | "motivo_bloqueio"> & { aprovador_id: string | null }>(
    `SELECT r.destino,r.vinculo,r.fonte_id,r.rubrica_id,r.id, r.numero, r.entidade_id, e.nome entidade, r.solicitante_id, us.nome solicitante, r.area_id, cc.nome area,
            to_char(r.data_necessidade, 'YYYY-MM-DD') data_necessidade, r.prioridade, r.justificativa, r.status, r.valor_compra_estimado::float valor,
            to_char(r.criado_em AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI') criado_em,
            to_char(r.enviada_em AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI') enviada_em, ap.nome aprovador, r.aprovador_id,
            to_char(r.decidida_em AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI') decidida_em
     FROM cmp_requisicoes r JOIN entidades e ON e.id = r.entidade_id JOIN usuarios us ON us.id = r.solicitante_id JOIN centros_custo cc ON cc.id = r.area_id
     LEFT JOIN usuarios ap ON ap.id = r.aprovador_id
     WHERE r.id = $1 AND r.entidade_id = ANY($2::uuid[])`,
    [id, ents],
  );
  if (!r) return null;
  const itens = await query<ItemReq>(
    `SELECT ri.id, ri.ordem, ri.item_id, i.codigo, ri.descricao, ri.unidade, ri.quantidade::float quantidade, ri.valor_unitario_estimado::float valor_unitario_estimado,
            ri.centro_custo_id, cc.nome centro, ri.justificativa, to_char(ri.data_necessidade, 'YYYY-MM-DD') data_necessidade, ri.local_atendimento_id, l.nome local,
            ri.qtd_estoque::float qtd_estoque, ri.qtd_compra::float qtd_compra, ri.status_compra, rs.status reserva_status, rs.recebido_por,
            to_char(rs.baixada_em AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI') entregue_em
     FROM cmp_requisicao_itens ri JOIN centros_custo cc ON cc.id = ri.centro_custo_id LEFT JOIN est_itens i ON i.id = ri.item_id
     LEFT JOIN est_locais l ON l.id = ri.local_atendimento_id LEFT JOIN est_reservas rs ON rs.requisicao_item_id = ri.id
     WHERE ri.requisicao_id = $1 ORDER BY ri.ordem`,
    [id],
  );
  const alcadas = await alcadasAtivas("requisicao");
  const ctx = { status: r.status, solicitante_id: r.solicitante_id, valor: r.valor, centros: itens.map((i) => i.centro_custo_id) };
  const decide = r.status === "aguardando_aprovacao" && podeExecutar("aprovar", u, ctx, alcadas).ok;
  const visivel = r.solicitante_id === u.id || r.aprovador_id === u.id || decide || veTodas(u);
  if (!visivel) return null;
  const [hist, anexos] = await Promise.all([
    query<Requisicao["historico"][number]>(
      `SELECT h.acao, h.de_status, h.para_status, h.motivo, h.detalhes, u.nome usuario, to_char(h.criado_em AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI') quando
       FROM cmp_requisicao_historico h LEFT JOIN usuarios u ON u.id = h.usuario_id WHERE h.requisicao_id = $1 ORDER BY h.id`,
      [id],
    ),
    query<Requisicao["anexos"][number]>(
      `SELECT a.id, a.nome, a.tamanho, to_char(a.criado_em AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI') quando, u.nome usuario
       FROM cmp_requisicao_anexos a LEFT JOIN usuarios u ON u.id = a.enviado_por WHERE a.requisicao_id = $1 ORDER BY a.criado_em`,
      [id],
    ),
  ]);
  const acoes: AcaoRequisicao[] = ["editar", "enviar", "aprovar", "devolver", "recusar", "cancelar"];
  const pode = {} as Record<AcaoRequisicao, boolean>;
  const motivo: Partial<Record<AcaoRequisicao, string>> = {};
  for (const a of acoes) {
    const x = podeExecutar(a, u, ctx, alcadas);
    pode[a] = x.ok;
    if (!x.ok) motivo[a] = x.motivo;
  }
  const { aprovador_id: _a, ...resto } = r;
  return { ...resto, itens, historico: hist, anexos, pode, motivo_bloqueio: motivo };
}

// ---------------------------------------------------------------- gravação

const qtd = z.coerce.number().positive("Quantidade precisa ser maior que zero.").max(9_999_999);
export const ItemEntrada = z.object({
  item_id: z.string().uuid().nullable().optional().transform((v) => v || null),
  descricao: z.string().trim().min(2, "Descreva o item.").max(300),
  unidade: z.string().trim().min(1, "Informe a unidade.").max(10),
  quantidade: qtd,
  valor_unitario_estimado: z.union([z.null(), z.literal(""), z.coerce.number().min(0)]).optional().transform((v) => (v === "" || v === undefined ? null : v)),
  centro_custo_id: z.string().uuid("Escolha o centro de custo do item."),
  justificativa: z.string().trim().max(1000).optional().nullable().transform((v) => v || null),
  data_necessidade: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable().or(z.literal("")).transform((v) => v || null),
  usar_estoque: z.boolean().default(false),
  local_atendimento_id: z.string().uuid().nullable().optional().or(z.literal("")).transform((v) => v || null),
});
export const RequisicaoEntrada = z.object({
destino:z.string().trim().max(250).optional(),vinculo:z.string().trim().max(250).optional(),origem_recurso:z.string().max(80).optional(),
  entidade_id: z.string().uuid("Escolha a entidade."),
  area_id: z.string().uuid("Escolha a área solicitante."),
  data_necessidade: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data de necessidade."),
  prioridade: z.enum(["baixa", "normal", "alta", "urgente"]),
  justificativa: z.string().trim().min(5, "Explique por que a compra é necessária.").max(2000),
  itens: z.array(ItemEntrada).min(1, "Inclua ao menos um item.").max(200),
  chave_envio: z.string().uuid(),
});
export type RequisicaoEntrada = z.infer<typeof RequisicaoEntrada>;

/** Grava os itens, dividindo entre almoxarifado (pelo disponível agora) e compra. */
async function gravarItens(c: PoolClient, reqId: string, itens: RequisicaoEntrada["itens"]) {
  await c.query("DELETE FROM cmp_requisicao_itens WHERE requisicao_id = $1", [reqId]);
  for (const [i, it] of itens.entries()) {
    let qtdEstoque = 0;
    let qtdCompra = it.quantidade;
    let local: string | null = null;
    if (it.item_id) {
      const ok = await c.query("SELECT 1 FROM est_itens WHERE id = $1 AND ativo", [it.item_id]);
      if (!ok.rowCount) throw new ErroCompras(`Item ${i + 1}: item do catálogo inativo ou inexistente.`);
    }
    if (it.usar_estoque) {
      if (!it.item_id || !it.local_atendimento_id) throw new ErroCompras(`Item ${i + 1}: para atender pelo almoxarifado, escolha o item do catálogo e o local.`);
      const s = await disponivelTravado(c, it.item_id, it.local_atendimento_id);
      const d = dividirAtendimento(it.quantidade, s.disponivel, true);
      qtdEstoque = d.qtd_estoque;
      qtdCompra = d.qtd_compra;
      local = qtdEstoque > 0 ? it.local_atendimento_id : null;
    }
    await c.query(
      `INSERT INTO cmp_requisicao_itens (requisicao_id, ordem, item_id, descricao, unidade, quantidade, valor_unitario_estimado, centro_custo_id, justificativa,
         data_necessidade, local_atendimento_id, qtd_estoque, qtd_compra)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
      [reqId, i + 1, it.item_id, it.descricao, it.unidade, it.quantidade, it.valor_unitario_estimado, it.centro_custo_id, it.justificativa, it.data_necessidade,
        local, qtdEstoque, qtdCompra],
    );
  }
  const r = await c.query<{ qtd_compra: number; valor_unitario_estimado: number | null }>(
    "SELECT qtd_compra::float qtd_compra, valor_unitario_estimado::float valor_unitario_estimado FROM cmp_requisicao_itens WHERE requisicao_id = $1", [reqId]);
  const valor = valorCompra(r.rows);
  await c.query("UPDATE cmp_requisicoes SET valor_compra_estimado = $2, atualizado_em = now() WHERE id = $1", [reqId, valor]);
  return valor;
}

async function detalhes(c:PoolClient,id:string,d:RequisicaoEntrada){
const [f,r]=d.origem_recurso?.split("/")??[]
if(f&&(!(z.uuid().safeParse(f).success)||!(await c.query("SELECT 1 FROM fin_fontes WHERE id=$1 AND entidade_id=$2 AND status='ativa'",[f,d.entidade_id])).rowCount))throw new ErroCompras("Fonte incompatível com a entidade.")
if(r&&(!(z.uuid().safeParse(r).success)||!(await c.query("SELECT 1 FROM fin_rubricas WHERE id=$1 AND fonte_id=$2 AND centro_id=ANY($3::uuid[])",[r,f,d.itens.map(i=>i.centro_custo_id)])).rowCount))throw new ErroCompras("Rubrica incompatível com o centro.")
await c.query("UPDATE cmp_requisicoes SET destino=$2,vinculo=$3,fonte_id=$4,rubrica_id=$5 WHERE id=$1",[id,d.destino,d.vinculo,f||null,r||null])
}
async function validarCabecalho(c: PoolClient, u: Usuario, d: RequisicaoEntrada) {
  const ents = await idsEntidades(u);
  if (!ents.includes(d.entidade_id)) throw new ErroCompras("Entidade fora do seu acesso.");
  const cc = await c.query("SELECT 1 FROM centros_custo WHERE id = ANY($1::uuid[]) AND ativo", [[d.area_id, ...d.itens.map((i) => i.centro_custo_id)]]);
  if ((cc.rowCount ?? 0) < new Set([d.area_id, ...d.itens.map((i) => i.centro_custo_id)]).size) throw new ErroCompras("Centro de custo inativo ou inexistente.");
}

/** Cria a requisição (rascunho) e, se pedido, já envia para aprovação. Reenvio com a mesma chave não duplica. */
export async function criarRequisicao(u: Usuario, d: RequisicaoEntrada, enviarJa: boolean, manutencaoId: string | null = null) {
  const id = await transaction(c => rascunhoNaTransacao(c, u, d, manutencaoId));
  if (enviarJa) await enviarRequisicao(u, id);
  return id;
}

/** Vincula a origem e o rascunho na mesma transação. */
export async function rascunhoNaTransacao(c: PoolClient, u: Usuario, d: RequisicaoEntrada, manutencaoId: string | null = null) {
    exigirSolicitar(u);
    const ja = await c.query<{ id: string }>("SELECT id FROM cmp_requisicoes WHERE chave_envio = $1", [d.chave_envio]);
    if (ja.rows[0]) return ja.rows[0].id;
    await validarCabecalho(c, u, d);
    const numero = await proximoNumero(c, "RC", Number(hojeBR().iso.slice(0, 4)));
    const r = await c.query<{ id: string }>(
      `INSERT INTO cmp_requisicoes (numero, entidade_id, solicitante_id, area_id, data_necessidade, prioridade, justificativa, chave_envio)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
      [numero, d.entidade_id, u.id, d.area_id, d.data_necessidade, d.prioridade, d.justificativa, d.chave_envio],
    );
    await detalhes(c,r.rows[0].id,d);
    await gravarItens(c, r.rows[0].id, d.itens);
    await historico(c, u, r.rows[0].id, "criar", null, "rascunho", null);
    if (manutencaoId) {
      // Requisição aberta pela ordem de manutenção: nasce vinculada a ela (o custo da compra volta para a ordem).
      try { await vincularRequisicaoNaTransacao(c, u, manutencaoId, r.rows[0].id); } catch (e) {
        if (e instanceof ErroPatrimonio) throw new ErroCompras(e.message);
        throw e;
      }
    }
    return r.rows[0].id;
}

async function travar(c: PoolClient, u: Usuario, id: string) {
  const ents = await idsEntidades(u);
  const r = await c.query<{ id: string; status: StatusRequisicao; solicitante_id: string; entidade_id: string; valor: number; numero: string }>(
    "SELECT id, status, solicitante_id, entidade_id, valor_compra_estimado::float valor, numero FROM cmp_requisicoes WHERE id = $1 FOR UPDATE", [id]);
  const req = r.rows[0];
  if (!req || !ents.includes(req.entidade_id)) throw new ErroCompras("Requisição não encontrada.");
  const centros = (await c.query<{ c: string }>("SELECT DISTINCT centro_custo_id::text c FROM cmp_requisicao_itens WHERE requisicao_id = $1", [id])).rows.map((x) => x.c);
  return { ...req, centros };
}

async function checar(c: PoolClient, u: Usuario, id: string, acao: AcaoRequisicao) {
  const req = await travar(c, u, id);
  const x = podeExecutar(acao, u, req, await alcadasAtivas("requisicao"));
  if (!x.ok) throw new ErroCompras(x.motivo);
  return req;
}

export async function atualizarRequisicao(u: Usuario, id: string, d: RequisicaoEntrada) {
  exigirSolicitar(u);
  await transaction(async (c) => {
    const req = await checar(c, u, id, "editar");
    await validarCabecalho(c, u, d);
    await c.query("UPDATE cmp_requisicoes SET entidade_id=$2, area_id=$3, data_necessidade=$4, prioridade=$5, justificativa=$6, atualizado_em=now() WHERE id=$1",
      [id, d.entidade_id, d.area_id, d.data_necessidade, d.prioridade, d.justificativa]);
    await detalhes(c,id,d);
    await gravarItens(c, id, d.itens);
    await historico(c, u, id, "editar", req.status, req.status, null);
  });
}

export async function enviarRequisicao(u: Usuario, id: string) {
  exigirSolicitar(u);
  await transaction(async (c) => {
    const req = await checar(c, u, id, "enviar");
    const itens = await c.query<{ descricao: string; quantidade: number; qtd_compra: number; valor_unitario_estimado: number | null; centro_custo_id: string }>(
      "SELECT descricao, quantidade::float quantidade, qtd_compra::float qtd_compra, valor_unitario_estimado::float valor_unitario_estimado, centro_custo_id FROM cmp_requisicao_itens WHERE requisicao_id = $1",
      [id],
    );
    const erro = validarItens(itens.rows);
    if (erro) throw new ErroCompras(erro);
    await c.query("UPDATE cmp_requisicoes SET status='aguardando_aprovacao', enviada_em=now(), atualizado_em=now() WHERE id=$1", [id]);
    await historico(c, u, id, "enviar", req.status, "aguardando_aprovacao", null, { valor_compra: req.valor });
  });
}

/**
 * Aprovação: confere a alçada, reserva no almoxarifado o que foi pedido do estoque (se o saldo
 * mudou, o que faltar passa para compra) e abre a necessidade de compra do restante.
 */
export async function aprovarRequisicao(u: Usuario, id: string, observacao: string | null) {
  exigirSolicitar(u);
  return transaction(async (c) => {
    const req = await checar(c, u, id, "aprovar");
    const itens = await c.query<{ id: string; ordem: number; item_id: string | null; local_atendimento_id: string | null; quantidade: number; qtd_estoque: number; qtd_compra: number }>(
      `SELECT id, ordem, item_id, local_atendimento_id, quantidade::float quantidade, qtd_estoque::float qtd_estoque, qtd_compra::float qtd_compra
       FROM cmp_requisicao_itens WHERE requisicao_id = $1 ORDER BY ordem`, [id]);
    const ajustes: { item: number; pedido_estoque: number; reservado: number }[] = [];
    for (const it of itens.rows) {
      let reservar = it.qtd_estoque;
      if (reservar > 0 && it.item_id && it.local_atendimento_id) {
        const s = await disponivelTravado(c, it.item_id, it.local_atendimento_id);
        reservar = Math.min(reservar, Math.max(0, s.disponivel));
        if (mil(reservar) < mil(it.qtd_estoque)) {
          ajustes.push({ item: it.ordem, pedido_estoque: it.qtd_estoque, reservado: reservar });
          const compra = (mil(it.quantidade) - mil(reservar)) / 1000;
          await c.query("UPDATE cmp_requisicao_itens SET qtd_estoque=$2, qtd_compra=$3, local_atendimento_id=$4 WHERE id=$1",
            [it.id, reservar, compra, reservar > 0 ? it.local_atendimento_id : null]);
        }
        if (mil(reservar) > 0)
          await c.query("INSERT INTO est_reservas (item_id, local_id, quantidade, requisicao_item_id) VALUES ($1,$2,$3,$4)",
            [it.item_id, it.local_atendimento_id, reservar, it.id]);
      }
    }
    await c.query("UPDATE cmp_requisicao_itens SET status_compra = 'pendente' WHERE requisicao_id = $1 AND qtd_compra > 0", [id]);
    const val = await c.query<{ qtd_compra: number; valor_unitario_estimado: number | null }>(
      "SELECT qtd_compra::float qtd_compra, valor_unitario_estimado::float valor_unitario_estimado FROM cmp_requisicao_itens WHERE requisicao_id = $1", [id]);
    const valor = valorCompra(val.rows);
    if (ajustes.length) {
      // O saldo do estoque mudou desde o envio: a parte a comprar cresceu e precisa caber na alçada de quem aprova.
      if (!alcadaCobre(await alcadasAtivas("requisicao"), u, valor, req.centros))
        throw new ErroCompras(`O saldo do estoque mudou e a compra subiu para R$ ${valor.toFixed(2)}, acima da sua alçada. Devolva para ajuste ou peça a quem tem alçada.`);
      const faltaValor = val.rows.some((x) => x.qtd_compra > 0 && !(x.valor_unitario_estimado && x.valor_unitario_estimado > 0));
      if (faltaValor) throw new ErroCompras("O saldo do estoque mudou e um item passou a ter compra sem valor estimado. Devolva para ajuste.");
    }
    await c.query("UPDATE cmp_requisicoes SET status='aprovada', aprovador_id=$2, decidida_em=now(), valor_compra_estimado=$3, atualizado_em=now() WHERE id=$1",
      [id, u.id, valor]);
    await historico(c, u, id, "aprovar", req.status, "aprovada", observacao, { valor_compra: valor, ajustes_de_estoque: ajustes });
    await concluirSeAtendida(c, u, id);
    return { ajustes, valor };
  });
}

async function decidir(u: Usuario, id: string, acao: "devolver" | "recusar" | "cancelar", motivo: string) {
  exigirSolicitar(u);
  const m = motivo.trim();
  if (m.length < 5) throw new ErroCompras("Explique o motivo.");
  const para = { devolver: "devolvida", recusar: "recusada", cancelar: "cancelada" }[acao];
  await transaction(async (c) => {
    const req = await checar(c, u, id, acao);
    await c.query(
      `UPDATE cmp_requisicoes SET status=$2, atualizado_em=now() ${acao === "cancelar" ? "" : ", aprovador_id=$3, decidida_em=now()"} WHERE id=$1`,
      acao === "cancelar" ? [id, para] : [id, para, u.id],
    );
    await historico(c, u, id, acao, req.status, para, m.slice(0, 1000));
  });
}
export const devolverRequisicao = (u: Usuario, id: string, motivo: string) => decidir(u, id, "devolver", motivo);
export const recusarRequisicao = (u: Usuario, id: string, motivo: string) => decidir(u, id, "recusar", motivo);
export const cancelarRequisicao = (u: Usuario, id: string, motivo: string) => decidir(u, id, "cancelar", motivo);

// ---------------------------------------------------------------- anexos

const MIMES = ["application/pdf", "image/png", "image/jpeg", "image/webp",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"];
export async function anexar(u: Usuario, id: string, arquivo: File) {
  exigirSolicitar(u);
  if (!arquivo || !arquivo.size) throw new ErroCompras("Escolha um arquivo.");
  if (arquivo.size > 3 * 1024 * 1024) throw new ErroCompras("O anexo pode ter até 3 MB.");
  if (!MIMES.includes(arquivo.type)) throw new ErroCompras("Formatos aceitos: PDF, imagem, Excel (.xlsx) ou Word (.docx).");
  const bytes = Buffer.from(await arquivo.arrayBuffer());
  if(!(await obterRequisicao(u,id))?.pode.editar)throw new ErroCompras("Requisição indisponível para edição.")
  let hash:string
  try{hash=await checarAnexoRequisicao(bytes,arquivo.type)}catch(e){throw new ErroCompras(e instanceof Falha?e.message:"Falha na validação do anexo.")}
  if(!process.env.DOCUMENTOS_CHAVE)throw new ErroCompras("Configure a chave de acesso aos anexos.")
  await transaction(async (c) => {
    const req = await checar(c, u, id, "editar");
    await c.query("INSERT INTO cmp_requisicao_anexos (requisicao_id, nome, mime, tamanho, conteudo, enviado_por) VALUES ($1,$2,$3,$4,$5,$6)",
      [id, arquivo.name.slice(0, 200), arquivo.type, arquivo.size, bytes, u.id]);
    await historico(c, u, id, "anexar", req.status, req.status, null, { hash, arquivo: arquivo.name.slice(0, 200) });
  });
}

export async function removerAnexo(u: Usuario, id: string, anexoId: string) {
  await transaction(async (c) => {
    const req = await checar(c, u, id, "editar");
    const r = await c.query<{ nome: string }>("DELETE FROM cmp_requisicao_anexos WHERE id = $1 AND requisicao_id = $2 RETURNING nome", [anexoId, id]);
    if (r.rows[0]) await historico(c, u, id, "remover_anexo", req.status, req.status, null, { arquivo: r.rows[0].nome });
  });
}

/** Conteúdo do anexo, só se o usuário enxerga a requisição. */
export async function lerAnexo(u: Usuario, id: string, anexoId: string) {
  if (!(await obterRequisicao(u, id))) return null;
  return one<{ nome: string; mime: string; conteudo: Buffer }>("SELECT nome, mime, conteudo FROM cmp_requisicao_anexos WHERE id = $1 AND requisicao_id = $2", [anexoId, id]);
}

// ---------------------------------------------------------------- compras e pendências

/** Saldo que restou para comprar, das requisições aprovadas (fila da equipe de Compras). */
export async function necessidadesDeCompra(u: Usuario) {
  if (!permite(u.perfil, "cmp.requisicoes", "comprar")) throw new ErroCompras("Seu perfil não acompanha as compras.");
  const ents = await idsEntidades(u);
  return query<{ id: string; requisicao_id: string; numero: string; solicitante: string; descricao: string; codigo: string | null; unidade: string; qtd_compra: number;
    quantidade: number; qtd_estoque: number; valor_unitario_estimado: number | null; centro: string; data_necessidade: string; prioridade: string; status_compra: string }>(
    `SELECT ri.id, r.id requisicao_id, r.numero, us.nome solicitante, ri.descricao, i.codigo, ri.unidade, ri.qtd_compra::float qtd_compra, ri.quantidade::float quantidade,
            ri.qtd_estoque::float qtd_estoque, ri.valor_unitario_estimado::float valor_unitario_estimado, cc.nome centro,
            to_char(COALESCE(ri.data_necessidade, r.data_necessidade), 'YYYY-MM-DD') data_necessidade, r.prioridade, ri.status_compra
     FROM cmp_requisicao_itens ri JOIN cmp_requisicoes r ON r.id = ri.requisicao_id JOIN usuarios us ON us.id = r.solicitante_id
     JOIN centros_custo cc ON cc.id = ri.centro_custo_id LEFT JOIN est_itens i ON i.id = ri.item_id
     WHERE r.status = 'aprovada' AND ri.qtd_compra > 0 AND ri.status_compra IN ('pendente', 'em_cotacao') AND r.entidade_id = ANY($1::uuid[])
     ORDER BY CASE r.prioridade WHEN 'urgente' THEN 0 WHEN 'alta' THEN 1 WHEN 'normal' THEN 2 ELSE 3 END, COALESCE(ri.data_necessidade, r.data_necessidade), r.numero, ri.ordem`,
    [ents],
  );
}

export async function pendenciasCompras(u: Usuario) {
  if (!permite(u.perfil, "cmp.requisicoes", "solicitar")) return null;
  const [aprovar, minhas] = await Promise.all([
    listarRequisicoes(u, { escopo: "aprovar" }),
    query<{ devolvidas: number; rascunhos: number }>(
      "SELECT COUNT(*) FILTER (WHERE status='devolvida')::int devolvidas, COUNT(*) FILTER (WHERE status='rascunho')::int rascunhos FROM cmp_requisicoes WHERE solicitante_id = $1",
      [u.id],
    ),
  ]);
  const necessidades = permite(u.perfil, "cmp.requisicoes", "comprar") ? (await necessidadesDeCompra(u)).length : 0;
  const entregas = permite(u.perfil, "est.estoque", "entregar")
    ? Number((await one<{ n: number }>("SELECT COUNT(*)::int n FROM est_reservas WHERE status = 'ativa'"))?.n ?? 0) : 0;
  return { aprovar: aprovar.length, valorAprovar: aprovar.reduce((a, r) => a + r.valor, 0), ...minhas[0], necessidades, entregas };
}
