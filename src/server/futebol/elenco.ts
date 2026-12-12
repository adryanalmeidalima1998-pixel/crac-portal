import "server-only";
import { temporadaAtual } from "../configuracao";
import type { PoolClient } from "pg";
import { z } from "zod";
import { one, query, transaction } from "../db";
import type { Usuario } from "../auth";
import { idsEntidades } from "../entidades";
import { permite, podeArea } from "@/lib/permissoes";
import { hojeBR } from "@/lib/periodo";
import { assignSlots, FIELD_SLOTS, pe, type FieldSlot } from "@/lib/futebol/campograma";
import { equipesVisiveis, idadeEm, movimentacao, type Equipe } from "@/lib/futebol/regras";

export class ErroFutebol extends Error {}
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const hoje = () => hojeBR().iso;
export const podeFut = (u: Usuario, acao: Parameters<typeof permite>[2]) => permite(u.perfil, "fut.futebol", acao);
export function exigirFut(u: Usuario, acao: Parameters<typeof permite>[2], msg?: string) {
  if (!podeFut(u, acao)) throw new ErroFutebol(msg ?? "Seu perfil não tem acesso a esta ação do Futebol.");
}

export async function historicoFut(c: PoolClient, u: Usuario, alvo: string, id: string, acao: string, detalhes: object = {}) {
  await c.query("INSERT INTO fut_historico (alvo_tipo, alvo_id, acao, detalhes, usuario_id) VALUES ($1,$2,$3,$4,$5)", [alvo, id, acao, JSON.stringify(detalhes), u.id]);
  await c.query("INSERT INTO auditoria (usuario_id, acao, alvo, detalhes) VALUES ($1,$2,$3,$4)", [u.id, `futebol.${alvo}.${acao}`, id, JSON.stringify(detalhes)]);
}

export type EquipeV = Equipe & { ordem: number; entidade_id: string; funcao: string | null };
/**
 * Equipes que o usuário enxerga: com "ver todas" (executivo, presidência, administrador), todas as da entidade;
 * a comissão técnica, só as equipes em que está cadastrada (Futebol > Equipes e comissão).
 */
export async function minhasEquipes(u: Usuario): Promise<EquipeV[]> {
  if (!podeFut(u, "ver")) return [];
  const ents = await idsEntidades(u);
  const todas = await query<EquipeV>(
    `SELECT e.id, e.codigo, e.nome, e.tipo, e.idade_maxima, e.ordem, e.entidade_id, c.funcao
     FROM fut_equipes e LEFT JOIN fut_comissao c ON c.equipe_id = e.id AND c.usuario_id = $2
     WHERE e.ativa AND e.entidade_id = ANY($1::uuid[]) ORDER BY e.ordem, e.nome`, [ents, u.id]);
  return equipesVisiveis(todas, podeFut(u, "ver_todas"), todas.filter((e) => e.funcao).map((e) => e.id));
}
export async function exigirEquipe(u: Usuario, equipeId: string) {
  if (!UUID.test(equipeId)) throw new ErroFutebol("Equipe não encontrada.");
  const e = (await minhasEquipes(u)).find((x) => x.id === equipeId);
  if (!e) throw new ErroFutebol("Equipe não encontrada.");
  return e;
}

// ---------------------------------------------------------------- elenco

export type AtletaElenco = {
  id: number; nome: string; posicao: string | null; numero: number | null; foto_id: number | null; altura: number | null; peso: number | null; pe_dominante: string | null; data_nascimento: string | null; idade: number | null;
  ativo: boolean; contrato_fim: string | null; equipe_id: string; temporada: number; desde: string; slot: FieldSlot | null; promovido: boolean; encerrado: boolean;
};

/** Atletas com vínculo aberto nas equipes pedidas (já filtradas pelo acesso do usuário), com a caixa do campograma. */
export async function elenco(u: Usuario, equipeIds: string[], temporada: number | null = null) {
  const visiveis = new Set((await minhasEquipes(u)).map((e) => e.id));
  const ids = equipeIds.filter((e) => visiveis.has(e));
  if (!ids.length) return [];
  // Sem temporada (ou na atual): vínculos abertos. Outra temporada: o último vínculo de cada atleta naquela temporada
  // nas equipes pedidas, mesmo que já encerrado (quem subiu da base continua aparecendo na base daquele ano).
  const l = await query<Omit<AtletaElenco, "idade" | "slot">>(
    temporada === null
      ? `SELECT s.id, s.nome, s.posicao, s.numero, s.foto_id, s.altura::float altura, s.peso::float peso, s.pe_dominante, to_char(s.data_nascimento,'YYYY-MM-DD') data_nascimento, COALESCE(s.ativo, true) ativo,
                to_char(s.contrato_fim,'YYYY-MM-DD') contrato_fim, v.equipe_id, v.temporada, to_char(v.inicio,'YYYY-MM-DD') desde, v.motivo = 'promocao' promovido, false encerrado
         FROM fut_vinculos v JOIN squad s ON s.id = v.atleta_id WHERE v.fim IS NULL AND v.equipe_id = ANY($1::uuid[])
         ORDER BY s.numero NULLS LAST, s.nome`
      : `SELECT * FROM (SELECT DISTINCT ON (s.id) s.id, s.nome, s.posicao, s.numero, s.foto_id, s.altura::float altura, s.peso::float peso, s.pe_dominante, to_char(s.data_nascimento,'YYYY-MM-DD') data_nascimento, COALESCE(s.ativo, true) ativo,
                to_char(s.contrato_fim,'YYYY-MM-DD') contrato_fim, v.equipe_id, v.temporada, to_char(v.inicio,'YYYY-MM-DD') desde, v.motivo = 'promocao' promovido, v.fim IS NOT NULL encerrado
         FROM fut_vinculos v JOIN squad s ON s.id = v.atleta_id WHERE v.temporada = $2 AND v.equipe_id = ANY($1::uuid[])
         ORDER BY s.id, v.inicio DESC) x ORDER BY numero NULLS LAST, nome`,
    temporada === null ? [ids] : [ids, temporada]);
  const slots = assignSlots(l.map((a) => ({ id: String(a.id), position: a.posicao, dominantFoot: pe(a.pe_dominante) })));
  const h = hoje();
  return l.map((a) => ({ ...a, idade: idadeEm(a.data_nascimento, h), slot: slots.get(String(a.id)) ?? null }));
}
export const SLOTS = FIELD_SLOTS;

/** O atleta, se estiver numa equipe visível (ou para quem vê todas). */
export async function obterAtleta(u: Usuario, id: number) {
  if (!podeFut(u, "ver") || !Number.isInteger(id)) return null;
  const s = await one<{ id: number; nome: string; posicao: string | null; numero: number | null; altura: number | null; peso: number | null; pe_dominante: string | null;
    data_nascimento: string | null; contrato_inicio: string | null; contrato_fim: string | null; ativo: boolean; parceiro_id: string | null; parceiro: string | null; foto_id: number | null }>(
    `SELECT s.id, s.nome, s.posicao, s.numero, s.foto_id, s.altura::float altura, s.peso::float peso, s.pe_dominante, to_char(s.data_nascimento,'YYYY-MM-DD') data_nascimento,
            to_char(s.contrato_inicio,'YYYY-MM-DD') contrato_inicio, to_char(s.contrato_fim,'YYYY-MM-DD') contrato_fim, COALESCE(s.ativo, true) ativo, s.parceiro_id,
            COALESCE(p.nome_fantasia, p.nome) parceiro
     FROM squad s LEFT JOIN parceiros p ON p.id = s.parceiro_id WHERE s.id = $1`, [id]);
  if (!s) return null;
  const vinculos = await query<{ id: string; equipe_id: string; equipe: string; tipo: string; temporada: number; inicio: string; fim: string | null; motivo: string; observacao: string | null; usuario: string | null }>(
    `SELECT v.id, e.id equipe_id, e.nome equipe, e.tipo, v.temporada, to_char(v.inicio,'YYYY-MM-DD') inicio, to_char(v.fim,'YYYY-MM-DD') fim, v.motivo, v.observacao, us.nome usuario
     FROM fut_vinculos v JOIN fut_equipes e ON e.id = v.equipe_id LEFT JOIN usuarios us ON us.id = v.criado_por WHERE v.atleta_id = $1 ORDER BY v.inicio DESC, v.criado_em DESC`, [id]);
  const atual = vinculos.find((v) => !v.fim) ?? null;
  const equipes = await minhasEquipes(u);
  const ids = new Set(equipes.map(e=>e.id));
  if (podeFut(u,"ver_todas") ? !vinculos.some(v=>ids.has(v.equipe_id)) : (!atual || !ids.has(atual.equipe_id))) return null;
  const vinculosVisiveis=vinculos.filter(v=>ids.has(v.equipe_id));
  const ents=await idsEntidades(u);
  // Contratos só para quem acessa o Jurídico (a comissão técnica não vê valores de contrato).
  const veContratos = podeArea(u.perfil, "juridico");
  const contratos = veContratos ? await query<{ id: string; numero: string; tipo: string; status: string; vigencia_inicio: string; vigencia_fim: string | null; valor_total: number }>(
    `SELECT k.id, k.numero, t.nome tipo, k.status, to_char(k.vigencia_inicio,'YYYY-MM-DD') vigencia_inicio, to_char(k.vigencia_fim,'YYYY-MM-DD') vigencia_fim, k.valor_total::float valor_total
     FROM fut_contratos_atleta fc JOIN jur_contratos k ON k.id = fc.contrato_id JOIN jur_tipos t ON t.id = k.tipo_id WHERE fc.atleta_id = $1 AND k.entidade_id=ANY($2::uuid[]) ORDER BY k.vigencia_inicio DESC`, [id,ents]) : [];
  const livres = veContratos && s.parceiro_id ? await query<{ id: string; numero: string; status: string }>(
    `SELECT k.id, k.numero, k.status FROM jur_contratos k JOIN jur_tipos t ON t.id = k.tipo_id
     WHERE t.modulo = 'futebol' AND k.especie = 'contrato' AND k.status <> 'cancelado' AND k.entidade_id=ANY($2::uuid[])
       AND EXISTS (SELECT 1 FROM jur_partes jp WHERE jp.contrato_id = k.id AND jp.parceiro_id = $1)
       AND NOT EXISTS (SELECT 1 FROM fut_contratos_atleta fc WHERE fc.contrato_id = k.id) ORDER BY k.numero`, [s.parceiro_id,ents]) : [];
  const hist = await query<{ acao: string; detalhes: Record<string, unknown>; usuario: string | null; quando: string }>(
    `SELECT h.acao, h.detalhes, us.nome usuario, to_char(h.criado_em AT TIME ZONE 'America/Sao_Paulo','DD/MM/YYYY HH24:MI') quando
     FROM fut_historico h LEFT JOIN usuarios us ON us.id = h.usuario_id WHERE h.alvo_tipo = 'atleta' AND h.alvo_id = $1 ORDER BY h.id DESC LIMIT 50`, [String(id)]);
  return {
    ...s, idade: idadeEm(s.data_nascimento, hoje()), vinculos:vinculosVisiveis, atual:atual&&ids.has(atual.equipe_id)?atual:null, contratos, contratosLivres: livres, historico: hist, ve_contratos: veContratos,
    pode_mover: podeFut(u, "cadastrar"), pode_minuta: veContratos && (u.perfil === "executivo" || u.perfil === "admin" || u.perfil === "presidencia" || u.perfil === "juridico"),
    equipes: podeFut(u, "cadastrar") ? equipes : [],
  };
}

export const Movimentacao = z.object({
  equipe_id: z.string().uuid("Escolha a equipe."),
  temporada: z.coerce.number().int().min(2000).max(2100),
  data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data."),
  observacao: z.string().trim().max(500).optional().nullable().transform((v) => v || null),
  chave: z.string().uuid(),
});
/**
 * Movimenta o atleta (ex.: promoção da Base ao Profissional): fecha o vínculo atual e abre o novo, no mesmo
 * cadastro e na mesma transação. A mesma confirmação reenviada não cria outro vínculo.
 */
export async function moverAtleta(u: Usuario, atletaId: number, d: z.infer<typeof Movimentacao>) {
  exigirFut(u, "cadastrar", "Só o executivo, a presidência e o administrador movimentam atletas entre equipes.");
  const para = await exigirEquipe(u, d.equipe_id);
  return transaction(async (c) => {
    const ja = (await c.query<{ id: string }>("SELECT id FROM fut_vinculos WHERE chave = $1", [d.chave])).rows[0];
    if (ja) return { id: ja.id, repetido: true };
    const s = (await c.query<{ nome: string; nascimento: string | null }>("SELECT nome, to_char(data_nascimento,'YYYY-MM-DD') nascimento FROM squad WHERE id = $1 FOR UPDATE", [atletaId])).rows[0];
    if (!s) throw new ErroFutebol("Atleta não encontrado.");
    const atual = (await c.query<{ id: string; equipe_id: string; temporada: number; inicio: string; codigo: string; nome: string; tipo: "profissional" | "base"; idade_maxima: number | null }>(
      `SELECT v.id, v.equipe_id, v.temporada, to_char(v.inicio,'YYYY-MM-DD') inicio, e.codigo, e.nome, e.tipo, e.idade_maxima
       FROM fut_vinculos v JOIN fut_equipes e ON e.id = v.equipe_id WHERE v.atleta_id = $1 AND v.fim IS NULL FOR UPDATE OF v`, [atletaId])).rows[0];
    const m = movimentacao(atual ? { id: atual.equipe_id, codigo: atual.codigo, nome: atual.nome, tipo: atual.tipo, idade_maxima: atual.idade_maxima } : null, para,
      { nascimento: s.nascimento, temporada: d.temporada, temporadaAtual: atual?.temporada ?? null });
    if (!m.ok) throw new ErroFutebol(m.motivo);
    if (atual && d.data < atual.inicio) throw new ErroFutebol("A data é anterior ao início do vínculo atual.");
    if (atual) await c.query("UPDATE fut_vinculos SET fim = $2 WHERE id = $1", [atual.id, d.data]);
    const id = (await c.query<{ id: string }>(
      "INSERT INTO fut_vinculos (atleta_id, equipe_id, temporada, inicio, motivo, observacao, chave, criado_por) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id",
      [atletaId, para.id, d.temporada, d.data, m.tipo, d.observacao, d.chave, u.id])).rows[0].id;
    await historicoFut(c, u, "atleta", String(atletaId), m.tipo, { de: atual?.nome ?? null, para: para.nome, temporada: d.temporada, data: d.data, observacao: d.observacao });
    return { id, repetido: false, motivo: m.tipo };
  });
}

/** Vínculo inicial de um atleta novo cadastrado pelo Elenco (na equipe escolhida ou no Profissional). */
export async function vincularNovoAtleta(u: Usuario, atletaId: number, equipeId: string | null, temporadaInformada?: number) {
  const temporada = temporadaInformada ?? (await temporadaAtual());
  const equipes = await minhasEquipes(u);
  const e = equipeId ? equipes.find((x) => x.id === equipeId) : equipes.find((x) => x.tipo === "profissional") ?? equipes[0];
  if (!e) return null;
  return transaction(async (c) => {
    if ((await c.query("SELECT 1 FROM fut_vinculos WHERE atleta_id = $1 AND fim IS NULL", [atletaId])).rowCount) return null;
    await c.query("INSERT INTO fut_vinculos (atleta_id, equipe_id, temporada, inicio, motivo, criado_por) VALUES ($1,$2,$3,$4,'cadastro',$5)", [atletaId, e.id, temporada, hoje(), u.id]);
    await historicoFut(c, u, "atleta", String(atletaId), "cadastro", { para: e.nome, temporada });
    return e.id;
  });
}

/** Ids dos atletas visíveis (para filtrar a API do Elenco existente). Null = todos. */
export async function atletasVisiveis(u: Usuario): Promise<number[] | null> {
  if (podeFut(u, "ver_todas") || !podeFut(u, "ver")) return null;
  const eq = (await minhasEquipes(u)).map((e) => e.id);
  return (await query<{ id: number }>("SELECT atleta_id id FROM fut_vinculos WHERE fim IS NULL AND equipe_id = ANY($1::uuid[])", [eq])).map((x) => x.id);
}

// ---------------------------------------------------------------- contratos (registro de origem no Jurídico)

/** Liga um contrato do Jurídico ao atleta (na geração da minuta pelo atleta ou depois). Tipos do módulo Futebol. */
export async function vincularContratoNaTransacao(c: PoolClient, u: Usuario, atletaId: number, contratoId: string) {
  const k = (await c.query<{ numero: string; especie: string; modulo: string; status: string }>(
    "SELECT k.numero, k.especie, t.modulo, k.status FROM jur_contratos k JOIN jur_tipos t ON t.id = k.tipo_id WHERE k.id = $1", [contratoId])).rows[0];
  if (!k) throw new ErroFutebol("Contrato não encontrado.");
  if (k.modulo !== "futebol") throw new ErroFutebol("Só contratos do módulo Futebol (imagem de atleta e afins) entram na ficha do atleta.");
  if (k.especie !== "contrato") throw new ErroFutebol("Vincule o contrato inicial; aditivos e distrato seguem com ele.");
  if (!(await c.query("SELECT 1 FROM squad WHERE id = $1", [atletaId])).rowCount) throw new ErroFutebol("Atleta não encontrado.");
  const ja = (await c.query<{ atleta_id: number }>("SELECT atleta_id FROM fut_contratos_atleta WHERE contrato_id = $1", [contratoId])).rows[0];
  if (ja) { if (ja.atleta_id === atletaId) return; throw new ErroFutebol(`O contrato ${k.numero} já está em outro atleta.`); }
  await c.query("INSERT INTO fut_contratos_atleta (contrato_id, atleta_id, criado_por) VALUES ($1,$2,$3)", [contratoId, atletaId, u.id]);
  await historicoFut(c, u, "atleta", String(atletaId), "contrato_vinculado", { contrato: k.numero });
}
export async function vincularContrato(u: Usuario, atletaId: number, contratoId: string) {
  exigirFut(u, "cadastrar");
  if (!podeArea(u.perfil, "juridico")) throw new ErroFutebol("Contratos: só para quem acessa o Jurídico.");
  return transaction((c) => vincularContratoNaTransacao(c, u, atletaId, contratoId));
}

/** Liga o atleta ao cadastro de parceiros (para ser parte de contrato). */
export async function definirParceiro(u: Usuario, atletaId: number, parceiroId: string | null) {
  exigirFut(u, "cadastrar");
  await transaction(async (c) => {
    if (parceiroId && !(await c.query("SELECT 1 FROM parceiros WHERE id = $1 AND ativo", [parceiroId])).rowCount) throw new ErroFutebol("Parceiro inativo.");
    const r = await c.query("UPDATE squad SET parceiro_id = $2 WHERE id = $1", [atletaId, parceiroId]);
    if (!r.rowCount) throw new ErroFutebol("Atleta não encontrado.");
    await historicoFut(c, u, "atleta", String(atletaId), "parceiro", { parceiro: parceiroId });
  });
}

// ---------------------------------------------------------------- equipes e comissão

export async function comissoes(u: Usuario) {
  exigirFut(u, "cadastrar");
  return query<{ equipe_id: string; usuario_id: string; nome: string; email: string; perfil: string; funcao: string }>(
    `SELECT c.equipe_id, u.id usuario_id, u.nome, u.email, u.perfil, c.funcao FROM fut_comissao c JOIN usuarios u ON u.id = c.usuario_id ORDER BY u.nome`);
}
export async function salvarComissao(u: Usuario, equipeId: string, usuarioId: string, funcao: string | null) {
  exigirFut(u, "cadastrar", "Só o executivo, a presidência e o administrador montam a comissão técnica.");
  await exigirEquipe(u, equipeId);
  await transaction(async (c) => {
    if (funcao === null) await c.query("DELETE FROM fut_comissao WHERE equipe_id = $1 AND usuario_id = $2", [equipeId, usuarioId]);
    else {
      const us = (await c.query<{ perfil: string }>("SELECT perfil FROM usuarios WHERE id = $1 AND ativo", [usuarioId])).rows[0];
      if (!us) throw new ErroFutebol("Usuário inativo.");
      if (!permite(us.perfil as Usuario["perfil"], "fut.futebol", "ver")) throw new ErroFutebol("O perfil deste usuário não acessa o Futebol (use o perfil Comissão técnica).");
      await c.query(`INSERT INTO fut_comissao (usuario_id, equipe_id, funcao) VALUES ($1,$2,$3) ON CONFLICT (usuario_id, equipe_id) DO UPDATE SET funcao = EXCLUDED.funcao`, [usuarioId, equipeId, funcao]);
    }
    await historicoFut(c, u, "equipe", equipeId, funcao ? "comissao" : "comissao_removida", { usuario: usuarioId, funcao });
  });
}
