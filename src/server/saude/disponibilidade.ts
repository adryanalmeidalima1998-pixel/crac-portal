import "server-only";
import type { PoolClient } from "pg";
import { query } from "../db";
import type { Usuario } from "../auth";
import { permite } from "@/lib/permissoes";
import { situacaoDoAtleta, situacaoDoCaso, type Situacao } from "@/lib/saude/disponibilidade";
import { atletasVisiveis } from "../futebol/elenco";

export class ErroSaude extends Error {}
export const podeSaude = (u: Usuario, acao: Parameters<typeof permite>[2]) => permite(u.perfil, "sau.saude", acao);

export type Disponibilidade = {
  atleta_id: number; nome: string; posicao: string | null; numero: number | null; equipe_id: string | null; equipe: string | null;
  situacao: Situacao; previsao_retorno: string | null; atualizado_em: string | null; foto_id: number | null;
};

/**
 * Consulta própria da disponibilidade, com os campos mínimos para o planejamento. Lê os casos abertos do DM
 * no servidor e devolve só a situação, a previsão e a data da última mudança: nenhum campo clínico sai daqui.
 * A comissão técnica vê só os atletas das equipes em que está (mesma regra do Futebol).
 */
export async function disponibilidade(u: Usuario, f: { equipe?: string | null } = {}): Promise<Disponibilidade[]> {
  if (!podeSaude(u, "disponibilidade")) throw new ErroSaude("Seu perfil não consulta a disponibilidade.");
  const visiveis = await atletasVisiveis(u);
  const p: unknown[] = [];
  const w = ["COALESCE(s.ativo, true)"];
  if (visiveis) { p.push(visiveis); w.push(`s.id = ANY($${p.length}::int[])`); }
  if (f.equipe) { p.push(f.equipe); w.push(`v.equipe_id::text = $${p.length}`); }
  const atletas = await query<{ id: number; nome: string; posicao: string | null; numero: number | null; equipe_id: string | null; equipe: string | null; ordem: number | null; foto_id: number | null }>(
    `SELECT s.id, s.nome, s.posicao, s.numero, v.equipe_id, e.nome equipe, e.ordem, s.foto_id
     FROM squad s LEFT JOIN fut_vinculos v ON v.atleta_id = s.id AND v.fim IS NULL LEFT JOIN fut_equipes e ON e.id = v.equipe_id
     WHERE ${w.join(" AND ")} ORDER BY e.ordem NULLS LAST, s.nome`, p);
  if (!atletas.length) return [];
  const casos = await query<{ atleta_id: number; status: string | null; estagio: string | null; disponibilidade: string | null; previsao_retorno: string | null; atualizado_em: string }>(
    `SELECT atleta_id, status, estagio, disponibilidade, previsao_retorno::text previsao_retorno,
            to_char(COALESCE(atualizado_em, criado_em), 'YYYY-MM-DD"T"HH24:MI:SS') atualizado_em
     FROM dm_cases WHERE atleta_id = ANY($1::int[])`, [atletas.map((a) => a.id)]);
  const ultima = await query<{ atleta_id: number; em: string }>(
    `SELECT atleta_id, to_char(max(registrado_em) AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM-DD"T"HH24:MI:SS') em FROM sau_disponibilidade_historico
     WHERE atleta_id = ANY($1::int[]) GROUP BY 1`, [atletas.map((a) => a.id)]);
  const porAtleta = new Map<number, typeof casos>();
  for (const c of casos) porAtleta.set(c.atleta_id, [...(porAtleta.get(c.atleta_id) ?? []), c]);
  const mud = new Map(ultima.map((x) => [x.atleta_id, x.em]));
  return atletas.map((a) => {
    const cs = porAtleta.get(a.id) ?? [];
    const s = situacaoDoAtleta(cs);
    return {
      atleta_id: a.id, nome: a.nome, posicao: a.posicao, numero: a.numero, equipe_id: a.equipe_id, equipe: a.equipe,
      situacao: s.situacao, previsao_retorno: s.previsao_retorno, atualizado_em: mud.get(a.id) ?? null, foto_id: a.foto_id,
    };
  });
}

/** Linhas do CSV de exportação: os mesmos campos mínimos da consulta. */
export function csvDisponibilidade(l: Disponibilidade[]): string {
  const esc = (v: unknown) => { const s = v == null ? "" : String(v); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const rot: Record<Situacao, string> = { indisponivel: "Indisponível", restrito: "Treina com restrição", disponivel: "Disponível" };
  return "﻿" + [["Atleta", "Posição", "Equipe", "Situação", "Previsão de retorno"].join(";"),
    ...l.map((d) => [d.nome, d.posicao, d.equipe, rot[d.situacao], d.previsao_retorno].map(esc).join(";"))].join("\n");
}

/** Atleta do cadastro pelo nome, quando o nome bate com um único atleta (os formulários do DM mandam o nome). */
export async function atletaPeloNome(c: PoolClient | null, nome: string | null | undefined): Promise<number | null> {
  if (!nome?.trim()) return null;
  const sqlq = "SELECT min(id) id, count(*)::int n FROM squad WHERE lower(btrim(nome)) = lower(btrim($1))";
  const r = c ? (await c.query<{ id: number | null; n: number }>(sqlq, [nome])).rows[0] : (await query<{ id: number | null; n: number }>(sqlq, [nome]))[0];
  return r && r.n === 1 ? r.id : null;
}

/**
 * Registra no histórico a situação que a comissão passa a ver, quando ela muda. Recalcula pelos casos abertos
 * do atleta (dentro da mesma transação da gravação do DM).
 */
export async function registrarDisponibilidade(c: PoolClient, usuarioId: string | null, atletaId: number | null, origem: "caso" | "alta" | "exclusao") {
  if (!atletaId) return;
  const casos = (await c.query<{ status: string | null; estagio: string | null; disponibilidade: string | null; previsao_retorno: string | null }>(
    "SELECT status, estagio, disponibilidade, previsao_retorno::text previsao_retorno FROM dm_cases WHERE atleta_id = $1", [atletaId])).rows;
  const s = situacaoDoAtleta(casos);
  const ult = (await c.query<{ situacao: string; previsao_retorno: string | null }>(
    "SELECT situacao, previsao_retorno::text previsao_retorno FROM sau_disponibilidade_historico WHERE atleta_id = $1 ORDER BY registrado_em DESC, id DESC LIMIT 1", [atletaId])).rows[0];
  if (ult ? ult.situacao === s.situacao && ult.previsao_retorno === s.previsao_retorno : s.situacao === "disponivel") return;
  await c.query("INSERT INTO sau_disponibilidade_historico (atleta_id, situacao, previsao_retorno, origem, registrado_por) VALUES ($1,$2,$3,$4,$5)",
    [atletaId, s.situacao, s.previsao_retorno, origem, usuarioId]);
}
export { situacaoDoCaso };
