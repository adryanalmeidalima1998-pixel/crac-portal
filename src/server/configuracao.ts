import "server-only";
import { cache } from "react";
import { z } from "zod";
import { one, query, transaction } from "./db";
import type { Usuario } from "./auth";
import { permite, type Acao } from "@/lib/permissoes";
import { hojeBR } from "@/lib/periodo";
import { MODULO_DA_ACAO } from "@/lib/configuracao";

export class ErroConfig extends Error {}
const exigir = (u: Usuario, a: Acao) => {
  if (!permite(u.perfil, "cfg.config", a)) throw new ErroConfig("Seu perfil não faz essa configuração.");
};
const auditar = (c: { query: (s: string, p: unknown[]) => Promise<unknown> }, u: Usuario, acao: string, alvo: string, detalhes: object) =>
  c.query("INSERT INTO auditoria (usuario_id, acao, alvo, detalhes) VALUES ($1, $2, $3, $4)", [u.id, acao, alvo, JSON.stringify({ origem: "portal", ...detalhes })]);

// ---------------------------------------------------------------- temporadas

export type Temporada = { ano: number; nome: string; inicio: string; fim: string; atual: boolean };
export const listarTemporadas = () => query<Temporada>("SELECT ano, nome, inicio::text inicio, fim::text fim, atual FROM cfg_temporadas ORDER BY ano DESC");

/** Temporada atual do clube (cadastro). Sem cadastro, segue a regra antiga: a partir de novembro vale a do ano seguinte. */
export const temporadaAtual = cache(async (): Promise<number> => {
  const r = await one<{ ano: number }>("SELECT ano FROM cfg_temporadas WHERE atual").catch(() => null);
  if (r) return r.ano;
  const h = hojeBR().iso;
  return Number(h.slice(0, 4)) + (h.slice(5, 7) >= "11" ? 1 : 0);
});

export const TemporadaForm = z.object({
  ano: z.coerce.number().int().min(2000, "Ano inválido.").max(2100, "Ano inválido."),
  nome: z.string().trim().min(2, "Dê um nome à temporada.").max(60),
  inicio: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe o início."),
  fim: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe o fim."),
  atual: z.boolean().default(false),
});
export async function salvarTemporada(u: Usuario, d: z.infer<typeof TemporadaForm>) {
  exigir(u, "temporadas");
  if (d.fim <= d.inicio) throw new ErroConfig("O fim vem antes do início.");
  await transaction(async (c) => {
    const sobrepoe = await c.query<{ ano: number }>("SELECT ano FROM cfg_temporadas WHERE ano <> $1 AND daterange(inicio, fim, '[]') && daterange($2::date, $3::date, '[]')", [d.ano, d.inicio, d.fim]);
    if (sobrepoe.rows[0]) throw new ErroConfig(`O período se sobrepõe à temporada ${sobrepoe.rows[0].ano}.`);
    const ant = (await c.query<Temporada>("SELECT ano, nome, inicio::text inicio, fim::text fim, atual FROM cfg_temporadas WHERE ano = $1", [d.ano])).rows[0] ?? null;
    if (d.atual) await c.query("UPDATE cfg_temporadas SET atual = false WHERE atual AND ano <> $1", [d.ano]);
    await c.query(
      `INSERT INTO cfg_temporadas (ano, nome, inicio, fim, atual, atualizado_por) VALUES ($1,$2,$3,$4,$5,$6)
       ON CONFLICT (ano) DO UPDATE SET nome = EXCLUDED.nome, inicio = EXCLUDED.inicio, fim = EXCLUDED.fim, atual = EXCLUDED.atual OR (cfg_temporadas.atual AND NOT $7),
         atualizado_por = EXCLUDED.atualizado_por, atualizado_em = now()`,
      [d.ano, d.nome, d.inicio, d.fim, d.atual, u.id, d.atual]);
    if (!(await c.query("SELECT 1 FROM cfg_temporadas WHERE atual")).rowCount) throw new ErroConfig("Uma temporada precisa ser a atual.");
    await auditar(c, u, "config.temporada", String(d.ano), { antes: ant, depois: d });
  });
}

// ---------------------------------------------------------------- numeração

export const PREFIXOS: Record<string, string> = {
  RC: "Requisição de compra", PC: "Pedido de compra", RE: "Recebimento", MOV: "Movimento de estoque", CP: "Conta a pagar", CR: "Conta a receber",
  CT: "Contrato", OP: "Oportunidade comercial", OM: "Ordem de manutenção", IM: "Imóvel", BP: "Bem patrimonial", DS: "Dispensação de suplemento",
  CM: "Consumo do DM", IMP: "Importação de planilha", INV: "Inventário", KT: "Entrega de kit",
};
export async function numeracao(u: Usuario) {
  exigir(u, "numeracao");
  const rows = await query<{ prefixo: string; ano: number; ultimo: number }>("SELECT prefixo, ano, ultimo FROM documento_sequencias ORDER BY prefixo, ano DESC");
  return rows.map((r) => ({ ...r, nome: PREFIXOS[r.prefixo] ?? r.prefixo, proximo: r.ano ? `${r.prefixo}-${r.ano}-${String(r.ultimo + 1).padStart(4, "0")}` : `${r.prefixo}-${String(r.ultimo + 1).padStart(4, "0")}` }));
}
/**
 * Avança a numeração (ex.: continuar a sequência do papel ou do sistema antigo). Só para frente: voltar geraria número
 * repetido, e o número é único em cada documento.
 */
export async function avancarNumeracao(u: Usuario, prefixo: string, ano: number, ultimo: number, motivo: string) {
  exigir(u, "numeracao");
  if (!/^[A-Z]{2,4}$/.test(prefixo) || !Number.isInteger(ano) || !Number.isInteger(ultimo) || ultimo < 0 || ultimo > 999999) throw new ErroConfig("Número inválido.");
  if (motivo.trim().length < 5) throw new ErroConfig("Explique por que a numeração muda.");
  await transaction(async (c) => {
    const r = (await c.query<{ ultimo: number }>("SELECT ultimo FROM documento_sequencias WHERE prefixo = $1 AND ano = $2 FOR UPDATE", [prefixo, ano])).rows[0];
    if (!r) throw new ErroConfig("Sequência não encontrada.");
    if (ultimo <= r.ultimo) throw new ErroConfig(`A numeração só avança: o último número usado é ${r.ultimo}.`);
    await c.query("UPDATE documento_sequencias SET ultimo = $3 WHERE prefixo = $1 AND ano = $2", [prefixo, ano, ultimo]);
    await auditar(c, u, "config.numeracao", `${prefixo}-${ano}`, { de: r.ultimo, para: ultimo, motivo: motivo.trim() });
  });
}

// ---------------------------------------------------------------- auditoria

export const FiltroAuditoria = z.object({
  de: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().catch(undefined),
  ate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().catch(undefined),
  usuario: z.string().uuid().optional().catch(undefined),
  modulo: z.string().max(40).optional().catch(undefined),
  q: z.string().trim().max(120).optional().catch(undefined),
  pagina: z.coerce.number().int().min(1).max(10000).optional().catch(1),
});
export type FiltroAuditoria = z.infer<typeof FiltroAuditoria>;

/** Trilha de auditoria com filtro por período, usuário, módulo (prefixo da ação) e texto no alvo ou nos detalhes. */
export async function consultarAuditoria(u: Usuario, f: FiltroAuditoria, limite = 100) {
  exigir(u, "auditoria");
  const p: unknown[] = [];
  const w: string[] = [];
  const add = (sql: string, v: unknown) => { p.push(v); w.push(sql.replace("?", `$${p.length}`)); };
  if (f.de) add("a.criado_em >= (?::date AT TIME ZONE 'America/Sao_Paulo')", f.de);
  if (f.ate) add("a.criado_em < ((?::date + 1) AT TIME ZONE 'America/Sao_Paulo')", f.ate);
  if (f.usuario) add("a.usuario_id = ?", f.usuario);
  if (f.modulo && MODULO_DA_ACAO[f.modulo]) {
    const prefixos = MODULO_DA_ACAO[f.modulo];
    p.push(prefixos.map((x) => `${x}%`));
    w.push(`a.acao LIKE ANY($${p.length}::text[])`);
  }
  if (f.q) add("(a.alvo ILIKE ? OR a.acao ILIKE $" + (p.length + 1) + " OR a.detalhes::text ILIKE $" + (p.length + 1) + ")", `%${f.q.replace(/[%_\\]/g, (c) => "\\" + c)}%`);
  const where = w.length ? `WHERE ${w.join(" AND ")}` : "";
  const pagina = f.pagina ?? 1;
  const [linhas, total] = await Promise.all([
    query<{ id: number; quando: string; usuario: string | null; perfil: string | null; acao: string; alvo: string | null; detalhes: Record<string, unknown> }>(
      `SELECT a.id, to_char(a.criado_em AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI:SS') quando, us.nome usuario, us.perfil, a.acao, a.alvo, a.detalhes
       FROM auditoria a LEFT JOIN usuarios us ON us.id = a.usuario_id ${where} ORDER BY a.criado_em DESC, a.id DESC LIMIT ${limite} OFFSET ${(pagina - 1) * limite}`, p),
    query<{ n: number }>(`SELECT COUNT(*)::int n FROM auditoria a ${where}`, p),
  ]);
  return { linhas, total: total[0].n, pagina, paginas: Math.max(1, Math.ceil(total[0].n / limite)) };
}

export async function usuariosAuditoria() {
  return query<{ id: string; nome: string }>("SELECT id, nome FROM usuarios ORDER BY nome");
}
