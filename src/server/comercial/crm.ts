import "server-only";
import { createHash } from "node:crypto";
import type { PoolClient } from "pg";
import Papa from "papaparse";
import readXlsxFile from "read-excel-file/node";
import { z } from "zod";
import { one, query, transaction } from "../db";
import type { Usuario } from "../auth";
import { idsEntidades } from "../entidades";
import { proximoNumero } from "../numeracao";
import { hojeBR } from "@/lib/periodo";
import { permite } from "@/lib/permissoes";
import { normalizar } from "@/lib/finance/importacao";
import {
  ETAPAS, alteracoes, chaveEmpresa, chaveOportunidade, converterLinhaCrm, type Etapa, type LinhaCrm, type MapaCrm, type Snapshot,
} from "@/lib/comercial/crm";

export class ErroCrm extends Error {}
const UUID = /^[0-9a-f-]{36}$/i;
const exigir = (u: Usuario, a: "ver" | "incluir" | "alterar" | "importar") => {
  if (!permite(u.perfil, "com.crm", a)) throw new ErroCrm("Seu perfil não pode fazer isso no CRM comercial.");
};

// ---------------------------------------------------------------- leitura do arquivo (no servidor)

export type AbaLida = { nome: string; linhas: unknown[][] };

/** Lê XLSX (todas as abas) ou CSV (separador e acentuação detectados). */
export async function lerPlanilha(nome: string, bytes: Buffer): Promise<AbaLida[]> {
  const n = nome.toLowerCase();
  if (n.endsWith(".csv") || n.endsWith(".txt")) {
    let texto = bytes.toString("utf8");
    if (texto.includes("�")) texto = bytes.toString("latin1");
    texto = texto.replace(/^﻿/, "");
    const r = Papa.parse<string[]>(texto, { skipEmptyLines: "greedy", delimiter: "" });
    return [{ nome: "CSV", linhas: r.data }];
  }
  if (n.endsWith(".xls")) throw new ErroCrm("Arquivo .xls antigo: abra no Excel e salve como .xlsx.");
  if (!n.endsWith(".xlsx")) throw new ErroCrm("Envie a planilha em .xlsx ou .csv.");
  try {
    const abas = await readXlsxFile(bytes);
    return abas.map((a) => ({ nome: a.sheet, linhas: a.data as unknown[][] }));
  } catch {
    throw new ErroCrm("Não consegui ler a planilha. Confira se é um .xlsx válido.");
  }
}

export const ConfigImportacao = z.object({
  temporada: z.coerce.number().int().min(2000).max(2100),
  abas: z.array(z.object({
    nome: z.string().min(1).max(100),
    linha_cabecalho: z.coerce.number().int().min(0).max(50),
    mapa: z.record(z.string(), z.coerce.number().int().min(0).max(200)),
  })).min(1, "Escolha ao menos uma aba."),
});
export type ConfigImportacao = z.infer<typeof ConfigImportacao>;

// ---------------------------------------------------------------- plano (prévia e confirmação usam o mesmo)

export type Acao = "criar" | "atualizar" | "sem_alteracao" | "repetida" | "rejeitar";
export type LinhaPlano = {
  aba: string; linha: number; acao: Acao; motivos: string[]; patrocinador: string | null; parceiro: { id: string | null; nome: string; novo: boolean } | null;
  cota: string | null; temporada: number | null; oportunidade: string | null; alteracoes: Record<string, [unknown, unknown]>; contrapartidas_novas: string[];
  repetida_de: string | null; original: string[]; dados?: LinhaCrm; chave?: string;
};

type ParceiroBase = { id: string; nome: string; nome_fantasia: string | null; documento: string | null };
type OportBase = Snapshot & { id: string; numero: string; chave_dedup: string; contrapartidas: string[] };

const celulaTexto = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : v === null || v === undefined ? "" : String(v));

async function planejar(c: PoolClient | null, cfg: ConfigImportacao, abas: AbaLida[]) {
  const q = <T extends object>(sql: string, p: unknown[] = []) => (c ? c.query(sql, p).then((r) => r.rows as T[]) : query(sql, p) as Promise<T[]>);
  const parceiros = await q<ParceiroBase>("SELECT id, nome, nome_fantasia, documento FROM parceiros WHERE ativo");
  const porDoc = new Map(parceiros.filter((p) => p.documento).map((p) => [p.documento!, p]));
  const porNome = new Map<string, ParceiroBase>();
  for (const p of parceiros) for (const n of [p.nome, p.nome_fantasia]) if (n) { const k = chaveEmpresa(n, null); if (!porNome.has(k)) porNome.set(k, p); }
  const ops = await q<OportBase>(
    `SELECT o.id, o.numero, o.chave_dedup, o.etapa, o.valor::float valor, o.contato_nome, o.contato_email, o.contato_telefone, o.responsavel_nome, o.proximo_passo,
            to_char(o.data_retorno,'YYYY-MM-DD') data_retorno, o.observacoes,
            COALESCE((SELECT array_agg(lower(x.descricao)) FROM com_contrapartidas x WHERE x.oportunidade_id = o.id AND x.status <> 'cancelada'), '{}') contrapartidas
     FROM com_oportunidades o`);
  const porChave = new Map(ops.map((o) => [o.chave_dedup, o]));

  // 1) Converte e valida cada linha; resolve o parceiro (CNPJ, senão nome normalizado).
  const out: LinhaPlano[] = [];
  const grupos = new Map<string, { primeira: LinhaPlano; linhas: LinhaPlano[] }>();
  for (const conf of cfg.abas) {
    const aba = abas.find((a) => a.nome === conf.nome);
    if (!aba) throw new ErroCrm(`A aba ${conf.nome} não está no arquivo.`);
    const mapa = conf.mapa as MapaCrm;
    if (mapa.patrocinador === undefined) throw new ErroCrm(`Aba ${conf.nome}: escolha a coluna do patrocinador.`);
    for (let i = conf.linha_cabecalho + 1; i < aba.linhas.length; i++) {
      const row = aba.linhas[i] ?? [];
      if (row.every((x) => celulaTexto(x).trim() === "")) continue;
      const original = row.map(celulaTexto);
      const r = converterLinhaCrm(row, mapa, cfg.temporada);
      if (!r.ok) {
        out.push({ aba: conf.nome, linha: i + 1, acao: "rejeitar", motivos: r.erros, patrocinador: celulaTexto(row[mapa.patrocinador]) || null, parceiro: null, cota: null, temporada: null,
          oportunidade: null, alteracoes: {}, contrapartidas_novas: [], repetida_de: null, original });
        continue;
      }
      const d = r.dados;
      const p = (d.documento && porDoc.get(d.documento)) || porNome.get(chaveEmpresa(d.patrocinador, null)) || null;
      const parceiro = p ? { id: p.id, nome: p.nome_fantasia ?? p.nome, novo: false } : { id: null, nome: d.patrocinador, novo: true };
      const chave = p ? chaveOportunidade(p.id, d.cota, d.temporada) : `novo:${chaveEmpresa(d.patrocinador, d.documento)}|${normalizar(d.cota) || "-"}|${d.temporada}`;
      const linha: LinhaPlano = { aba: conf.nome, linha: i + 1, acao: "sem_alteracao", motivos: [], patrocinador: d.patrocinador, parceiro, cota: d.cota, temporada: d.temporada,
        oportunidade: null, alteracoes: {}, contrapartidas_novas: [], repetida_de: null, original, dados: d, chave };
      out.push(linha);
      const g = grupos.get(chave);
      if (g) { g.linhas.push(linha); linha.acao = "repetida"; linha.repetida_de = `${g.primeira.aba} linha ${g.primeira.linha}`; }
      else grupos.set(chave, { primeira: linha, linhas: [linha] });
    }
  }
  // 2) Mesma oportunidade repetida no arquivo: consolida (vale o último valor preenchido de cada campo) e compara com o banco uma vez.
  for (const [chave, g] of grupos) {
    const merged = g.linhas.reduce<LinhaCrm>((acc, l) => {
      const d = l.dados!;
      const m = { ...acc } as Record<string, unknown>;
      for (const [k, v] of Object.entries(d)) if (v !== null && v !== undefined && !(Array.isArray(v) && !v.length)) m[k] = k === "contrapartidas" ? [...new Set([...(acc.contrapartidas ?? []), ...(v as string[])])] : v;
      return m as LinhaCrm;
    }, { ...g.linhas[0].dados!, contrapartidas: [] });
    const existente = g.primeira.parceiro?.id ? porChave.get(chave) : undefined;
    const snap: Snapshot = existente ?? { etapa: "prospeccao", valor: null, contato_nome: null, contato_email: null, contato_telefone: null, responsavel_nome: null, proximo_passo: null, data_retorno: null, observacoes: null };
    const alt = alteracoes(snap, merged) as Record<string, [unknown, unknown]>;
    const tem = new Set((existente?.contrapartidas ?? []).map((x) => x.toLowerCase()));
    const novasCp: string[] = [];
    for (const x of merged.contrapartidas) if (!tem.has(x.toLowerCase())) { tem.add(x.toLowerCase()); novasCp.push(x); }
    const p = g.primeira;
    p.dados = merged;
    p.oportunidade = existente?.numero ?? null;
    p.contrapartidas_novas = novasCp;
    if (!existente) { p.acao = "criar"; p.alteracoes = {}; }
    else { p.acao = Object.keys(alt).length || novasCp.length ? "atualizar" : "sem_alteracao"; p.alteracoes = alt; }
    for (const l of g.linhas.slice(1)) l.oportunidade = p.oportunidade;
  }
  const resumo = {
    criar: out.filter((l) => l.acao === "criar").length, atualizar: out.filter((l) => l.acao === "atualizar").length,
    sem_alteracao: out.filter((l) => l.acao === "sem_alteracao").length, repetida: out.filter((l) => l.acao === "repetida").length,
    rejeitar: out.filter((l) => l.acao === "rejeitar").length,
    parceiros_novos: new Set(out.filter((l) => l.parceiro?.novo).map((l) => chaveEmpresa(l.patrocinador!, l.dados?.documento ?? null))).size,
  };
  return { linhas: out, resumo };
}

const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");

/** Prévia: lê o arquivo enviado, aplica o mapeamento e diz o que será criado, atualizado ou rejeitado. Não grava nada. */
export async function previaImportacao(u: Usuario, nome: string, bytes: Buffer, cfg: ConfigImportacao) {
  exigir(u, "importar");
  if (bytes.length > 5 * 1024 * 1024) throw new ErroCrm("A planilha pode ter até 5 MB.");
  const abas = await lerPlanilha(nome, bytes);
  const plano = await planejar(null, cfg, abas);
  const anterior = await one<{ numero: string; quando: string }>(
    "SELECT numero, to_char(criado_em AT TIME ZONE 'America/Sao_Paulo','DD/MM/YYYY HH24:MI') quando FROM com_importacoes WHERE sha256 = $1 ORDER BY criado_em DESC LIMIT 1", [sha(bytes)]);
  return { ...plano, linhas: plano.linhas.map(({ dados: _d, chave: _c, ...l }) => l), lote_anterior: anterior };
}

/**
 * Confirma: refaz o plano dentro da transação (com trava), grava o lote original e aplica as linhas válidas.
 * O mesmo envio (chave) não grava duas vezes; reimportar o mesmo arquivo não duplica oportunidades.
 */
export async function confirmarImportacao(u: Usuario, nome: string, bytes: Buffer, cfg: ConfigImportacao, chave: string) {
  exigir(u, "importar");
  if (!z.string().uuid().safeParse(chave).success) throw new ErroCrm("Envio inválido.");
  const ents = await idsEntidades(u);
  if (!ents.length) throw new ErroCrm("Usuário sem entidade.");
  const abas = await lerPlanilha(nome, bytes);
  return transaction(async (c) => {
    const ja = await c.query<{ id: string; numero: string }>("SELECT id, numero FROM com_importacoes WHERE chave_envio = $1", [chave]);
    if (ja.rows[0]) return { ...ja.rows[0], repetido: true };
    await c.query("SELECT pg_advisory_xact_lock(hashtextextended('com_importacao', 0))");
    const plano = await planejar(c, cfg, abas);
    const entidade = (await c.query<{ id: string }>("SELECT id FROM entidades WHERE nome_curto = 'CRAC' AND id = ANY($1::uuid[])", [ents])).rows[0]?.id ?? ents[0];
    const ano = Number(hojeBR().iso.slice(0, 4));
    const numero = await proximoNumero(c, "IMP", ano);
    const imp = (await c.query<{ id: string }>(
      `INSERT INTO com_importacoes (numero, arquivo, sha256, tamanho, conteudo, temporada, abas, resultado, criadas, atualizadas, sem_alteracao, rejeitadas, chave_envio, criado_por)
       VALUES ($1,$2,$3,$4,$5,$6,$7,'[]',0,0,0,0,$8,$9) RETURNING id`,
      [numero, nome.slice(0, 200), sha(bytes), bytes.length, bytes, cfg.temporada, JSON.stringify(cfg.abas.map((a) => ({ ...a, cabecalho: (abas.find((x) => x.nome === a.nome)?.linhas[a.linha_cabecalho] ?? []).map(celulaTexto) }))), chave, u.id])).rows[0].id;
    const usuarios = await c.query<{ id: string; nome: string }>("SELECT id, nome FROM usuarios WHERE ativo");
    const respId = (n: string | null) => (n ? usuarios.rows.find((x) => normalizar(x.nome) === normalizar(n))?.id ?? null : null);
    const novosParceiros = new Map<string, string>();
    const resultado: object[] = [];
    for (const l of plano.linhas) {
      if (l.acao === "rejeitar" || l.acao === "repetida" || !l.dados) {
        resultado.push({ aba: l.aba, linha: l.linha, acao: l.acao, motivos: l.motivos, repetida_de: l.repetida_de, original: l.original });
        continue;
      }
      const d = l.dados;
      let parceiroId = l.parceiro!.id;
      if (!parceiroId) {
        const k = chaveEmpresa(d.patrocinador, d.documento);
        parceiroId = novosParceiros.get(k) ?? null;
        if (!parceiroId) {
          parceiroId = (await c.query<{ id: string }>(
            "INSERT INTO parceiros (tipo_pessoa, nome, documento, papeis, email, telefone, observacoes) VALUES ($1,$2,$3,'{patrocinador}',$4,$5,$6) RETURNING id",
            [d.documento?.length === 11 ? "PF" : "PJ", d.patrocinador, d.documento, d.email, d.telefone, `Cadastrado pela importação ${numero}.`])).rows[0].id;
          novosParceiros.set(k, parceiroId);
        }
      } else {
        await c.query("UPDATE parceiros SET papeis = array(SELECT DISTINCT unnest(papeis || '{patrocinador}'::text[])) WHERE id = $1 AND NOT ('patrocinador' = ANY(papeis))", [parceiroId]);
      }
      const ch = chaveOportunidade(parceiroId, d.cota, d.temporada);
      let op = (await c.query<{ id: string; numero: string; etapa: Etapa }>("SELECT id, numero, etapa FROM com_oportunidades WHERE chave_dedup = $1 FOR UPDATE", [ch])).rows[0];
      let acao: string = l.acao;
      if (!op) {
        const num = await proximoNumero(c, "OP", ano);
        op = (await c.query<{ id: string; numero: string; etapa: Etapa }>(
          `INSERT INTO com_oportunidades (numero, entidade_id, parceiro_id, temporada, cota, etapa, valor, contato_nome, contato_email, contato_telefone, responsavel_id, responsavel_nome,
             proximo_passo, data_retorno, observacoes, chave_dedup, origem, criado_por)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,'importacao',$17) RETURNING id, numero, etapa`,
          [num, entidade, parceiroId, d.temporada, d.cota, d.etapa ?? "prospeccao", d.valor, d.contato, d.email, d.telefone, respId(d.responsavel), d.responsavel,
            d.proximo_passo, d.data_retorno, d.observacoes, ch, u.id])).rows[0];
        await c.query("INSERT INTO com_historico (oportunidade_id, acao, para_etapa, importacao_id, alteracoes, usuario_id) VALUES ($1,'criar',$2,$3,$4,$5)",
          [op.id, op.etapa, imp, JSON.stringify({ aba: l.aba, linha: l.linha }), u.id]);
        acao = "criar";
      } else if (Object.keys(l.alteracoes).length) {
        const sets: string[] = [], params: unknown[] = [op.id];
        for (const [k, [, v]] of Object.entries(l.alteracoes)) { params.push(v); sets.push(`${k} = $${params.length}`); }
        if (l.alteracoes.responsavel_nome) { params.push(respId(l.alteracoes.responsavel_nome[1] as string)); sets.push(`responsavel_id = $${params.length}`); }
        await c.query(`UPDATE com_oportunidades SET ${sets.join(", ")}, atualizado_em = now() WHERE id = $1`, params);
        await c.query("INSERT INTO com_historico (oportunidade_id, acao, de_etapa, para_etapa, alteracoes, importacao_id, usuario_id) VALUES ($1,'importar',$2,$3,$4,$5,$6)",
          [op.id, op.etapa, (l.alteracoes.etapa?.[1] as string) ?? op.etapa, JSON.stringify({ ...l.alteracoes, _linha: `${l.aba} linha ${l.linha}` }), imp, u.id]);
      }
      for (const cp of l.contrapartidas_novas)
        await c.query("INSERT INTO com_contrapartidas (oportunidade_id, descricao, importacao_id, criado_por) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING", [op.id, cp, imp, u.id]);
      resultado.push({ aba: l.aba, linha: l.linha, acao, oportunidade: op.numero, alteracoes: l.alteracoes, contrapartidas: l.contrapartidas_novas, repetida_de: l.repetida_de, original: l.original });
    }
    const r = plano.resumo;
    // Linhas repetidas apontam para a oportunidade da primeira linha do grupo.
    const porRef = new Map((resultado as { aba: string; linha: number; oportunidade?: string }[]).filter((x) => x.oportunidade).map((x) => [`${x.aba} linha ${x.linha}`, x.oportunidade]));
    for (const x of resultado as { acao: string; repetida_de?: string | null; oportunidade?: string }[]) if (x.acao === "repetida" && x.repetida_de) x.oportunidade = porRef.get(x.repetida_de);
    await c.query("UPDATE com_importacoes SET resultado = $2, criadas = $3, atualizadas = $4, sem_alteracao = $5, rejeitadas = $6 WHERE id = $1",
      [imp, JSON.stringify(resultado), r.criar, r.atualizar, r.sem_alteracao + r.repetida, r.rejeitar]);
    await c.query("INSERT INTO auditoria (usuario_id, acao, alvo, detalhes) VALUES ($1, 'comercial.importar', $2, $3)", [u.id, numero, JSON.stringify({ arquivo: nome, ...r })]);
    return { id: imp, numero, repetido: false, resumo: r };
  });
}

export const listarImportacoes = (u: Usuario) => {
  exigir(u, "ver");
  return query<{ id: string; numero: string; arquivo: string; temporada: number; criadas: number; atualizadas: number; sem_alteracao: number; rejeitadas: number; usuario: string | null; quando: string; sha256: string }>(
    `SELECT i.id, i.numero, i.arquivo, i.temporada, i.criadas, i.atualizadas, i.sem_alteracao, i.rejeitadas, u.nome usuario, i.sha256,
            to_char(i.criado_em AT TIME ZONE 'America/Sao_Paulo','DD/MM/YYYY HH24:MI') quando
     FROM com_importacoes i LEFT JOIN usuarios u ON u.id = i.criado_por ORDER BY i.criado_em DESC LIMIT 200`);
};
export async function obterImportacao(u: Usuario, id: string) {
  exigir(u, "ver");
  if (!UUID.test(id)) return null;
  return one<{ id: string; numero: string; arquivo: string; temporada: number; abas: { nome: string; linha_cabecalho: number; cabecalho: string[]; mapa: Record<string, number> }[];
    resultado: { aba: string; linha: number; acao: string; oportunidade?: string; motivos?: string[]; alteracoes?: Record<string, [unknown, unknown]>; contrapartidas?: string[]; repetida_de?: string | null; original: string[] }[];
    criadas: number; atualizadas: number; sem_alteracao: number; rejeitadas: number; usuario: string | null; quando: string }>(
    `SELECT i.id, i.numero, i.arquivo, i.temporada, i.abas, i.resultado, i.criadas, i.atualizadas, i.sem_alteracao, i.rejeitadas, u.nome usuario,
            to_char(i.criado_em AT TIME ZONE 'America/Sao_Paulo','DD/MM/YYYY HH24:MI') quando
     FROM com_importacoes i LEFT JOIN usuarios u ON u.id = i.criado_por WHERE i.id = $1`, [id]);
}
export async function arquivoImportacao(u: Usuario, id: string) {
  exigir(u, "importar");
  if (!UUID.test(id)) return null;
  return one<{ arquivo: string; conteudo: Buffer }>("SELECT arquivo, conteudo FROM com_importacoes WHERE id = $1", [id]);
}

// ---------------------------------------------------------------- funil e oportunidade

export type CartaoFunil = {
  id: string; numero: string; parceiro: string; cota: string | null; temporada: number; etapa: Etapa; valor: number | null; responsavel: string | null;
  proximo_passo: string | null; data_retorno: string | null; contrato: string | null; contrato_status: string | null; tarefas_abertas: number; contrapartidas: number;
};

export async function funil(u: Usuario, f: { temporada?: number | null; responsavel?: string | null; q?: string | null }) {
  exigir(u, "ver");
  const p: unknown[] = [await idsEntidades(u)];
  const w = ["o.entidade_id = ANY($1::uuid[])"];
  if (f.temporada) { p.push(f.temporada); w.push(`o.temporada = $${p.length}`); }
  if (f.responsavel === "eu") { p.push(u.id); w.push(`o.responsavel_id = $${p.length}`); }
  if (f.q?.trim()) { p.push(`%${f.q.trim().replace(/[%_\\]/g, (c) => "\\" + c)}%`); w.push(`(o.numero ILIKE $${p.length} OR pa.nome ILIKE $${p.length} OR COALESCE(pa.nome_fantasia,'') ILIKE $${p.length} OR COALESCE(o.cota,'') ILIKE $${p.length})`); }
  return query<CartaoFunil>(
    `SELECT o.id, o.numero, COALESCE(pa.nome_fantasia, pa.nome) parceiro, o.cota, o.temporada, o.etapa, o.valor::float valor, COALESCE(ur.nome, o.responsavel_nome) responsavel,
            o.proximo_passo, to_char(o.data_retorno,'YYYY-MM-DD') data_retorno, k.numero contrato, k.status contrato_status,
            (SELECT COUNT(*) FROM com_tarefas t WHERE t.oportunidade_id = o.id AND t.concluida_em IS NULL)::int tarefas_abertas,
            (SELECT COUNT(*) FROM com_contrapartidas x WHERE x.oportunidade_id = o.id AND x.status <> 'cancelada')::int contrapartidas
     FROM com_oportunidades o JOIN parceiros pa ON pa.id = o.parceiro_id LEFT JOIN usuarios ur ON ur.id = o.responsavel_id LEFT JOIN jur_contratos k ON k.id = o.contrato_id
     WHERE ${w.join(" AND ")} ORDER BY o.data_retorno NULLS LAST, o.valor DESC NULLS LAST LIMIT 1000`, p);
}

export async function obterOportunidade(u: Usuario, id: string) {
  exigir(u, "ver");
  if (!UUID.test(id)) return null;
  const o = await one<{
    id: string; numero: string; parceiro_id: string; parceiro: string; parceiro_documento: string | null; temporada: number; cota: string | null; etapa: Etapa; valor: number | null;
    contato_nome: string | null; contato_email: string | null; contato_telefone: string | null; responsavel_id: string | null; responsavel: string | null; proximo_passo: string | null;
    data_retorno: string | null; observacoes: string | null; motivo_perda: string | null; contrato_id: string | null; origem: string; criado_em: string; entidade_id: string;
  }>(
    `SELECT o.id, o.numero, o.parceiro_id, COALESCE(pa.nome_fantasia, pa.nome) parceiro, pa.documento parceiro_documento, o.temporada, o.cota, o.etapa, o.valor::float valor,
            o.contato_nome, o.contato_email, o.contato_telefone, o.responsavel_id, COALESCE(ur.nome, o.responsavel_nome) responsavel, o.proximo_passo,
            to_char(o.data_retorno,'YYYY-MM-DD') data_retorno, o.observacoes, o.motivo_perda, o.contrato_id, o.origem, o.entidade_id,
            to_char(o.criado_em AT TIME ZONE 'America/Sao_Paulo','DD/MM/YYYY') criado_em
     FROM com_oportunidades o JOIN parceiros pa ON pa.id = o.parceiro_id LEFT JOIN usuarios ur ON ur.id = o.responsavel_id
     WHERE o.id = $1 AND o.entidade_id = ANY($2::uuid[])`, [id, await idsEntidades(u)]);
  if (!o) return null;
  const [propostas, tarefas, contrapartidas, historico, contrato, contratosDoParceiro] = await Promise.all([
    query<{ id: string; versao: number; valor: number; enviada_em: string; validade: string | null; status: string; descricao: string | null }>(
      "SELECT id, versao, valor::float valor, to_char(enviada_em,'YYYY-MM-DD') enviada_em, to_char(validade,'YYYY-MM-DD') validade, status, descricao FROM com_propostas WHERE oportunidade_id = $1 ORDER BY versao DESC", [id]),
    query<{ id: string; descricao: string; responsavel: string | null; prazo: string | null; concluida_em: string | null }>(
      `SELECT t.id, t.descricao, u.nome responsavel, to_char(t.prazo,'YYYY-MM-DD') prazo, to_char(t.concluida_em AT TIME ZONE 'America/Sao_Paulo','DD/MM/YYYY') concluida_em
       FROM com_tarefas t LEFT JOIN usuarios u ON u.id = t.responsavel_id WHERE t.oportunidade_id = $1 ORDER BY t.concluida_em NULLS FIRST, t.prazo NULLS LAST`, [id]),
    query<{ id: string; descricao: string; quantidade: string | null; prazo: string | null; status: string; entregue_em: string | null; evidencia: string | null; lote: string | null }>(
      `SELECT x.id, x.descricao, x.quantidade, to_char(x.prazo,'YYYY-MM-DD') prazo, x.status, to_char(x.entregue_em,'YYYY-MM-DD') entregue_em, x.evidencia, i.numero lote
       FROM com_contrapartidas x LEFT JOIN com_importacoes i ON i.id = x.importacao_id WHERE x.oportunidade_id = $1 ORDER BY x.status = 'cancelada', x.prazo NULLS LAST, x.criado_em`, [id]),
    query<{ acao: string; de_etapa: string | null; para_etapa: string | null; alteracoes: Record<string, unknown>; lote: string | null; lote_id: string | null; motivo: string | null; usuario: string | null; quando: string }>(
      `SELECT h.acao, h.de_etapa, h.para_etapa, h.alteracoes, i.numero lote, i.id lote_id, h.motivo, u.nome usuario,
              to_char(h.criado_em AT TIME ZONE 'America/Sao_Paulo','DD/MM/YYYY HH24:MI') quando
       FROM com_historico h LEFT JOIN usuarios u ON u.id = h.usuario_id LEFT JOIN com_importacoes i ON i.id = h.importacao_id WHERE h.oportunidade_id = $1 ORDER BY h.id`, [id]),
    o.contrato_id ? one<{ id: string; numero: string; status: string; vigencia_inicio: string; vigencia_fim: string | null; valor_contrato: number; titulo_id: string | null; titulo: string | null;
      valor_titulo: number | null; recebido: number; em_aberto: number; parcelas: number; aditivos: number }>(
      `SELECT k.id, k.numero, k.status, to_char(k.vigencia_inicio,'YYYY-MM-DD') vigencia_inicio, to_char(k.vigencia_fim,'YYYY-MM-DD') vigencia_fim, k.valor_total::float valor_contrato,
              t.id titulo_id, t.numero titulo, t.valor_total::float valor_titulo,
              COALESCE((SELECT SUM(b.valor) FROM fin_baixas b JOIN fin_parcelas p ON p.id = b.parcela_id WHERE p.titulo_id = t.id AND b.estornada_em IS NULL), 0)::float recebido,
              COALESCE((SELECT SUM(p.valor) FROM fin_parcelas p WHERE p.titulo_id = t.id), 0)::float
                - COALESCE((SELECT SUM(b.valor) FROM fin_baixas b JOIN fin_parcelas p ON p.id = b.parcela_id WHERE p.titulo_id = t.id AND b.estornada_em IS NULL), 0)::float em_aberto,
              (SELECT COUNT(*) FROM fin_parcelas p WHERE p.titulo_id = t.id)::int parcelas,
              (SELECT COUNT(*) FROM jur_contratos a WHERE a.contrato_pai_id = k.id)::int aditivos
       FROM jur_contratos k LEFT JOIN fin_titulos t ON t.id = k.titulo_id AND t.cancelado_em IS NULL WHERE k.id = $1`, [o.contrato_id]) : Promise.resolve(null),
    query<{ id: string; numero: string; status: string }>(
      `SELECT k.id, k.numero, k.status FROM jur_contratos k JOIN jur_tipos t ON t.id = k.tipo_id JOIN jur_partes jp ON jp.contrato_id = k.id
       WHERE t.codigo = 'patrocinio' AND k.especie = 'contrato' AND jp.parceiro_id = $1 AND k.status <> 'cancelado'
         AND NOT EXISTS (SELECT 1 FROM com_oportunidades x WHERE x.contrato_id = k.id AND x.id <> $2) ORDER BY k.criado_em DESC`, [o.parceiro_id, id]),
  ]);
  return { ...o, propostas, tarefas, contrapartidas, historico, contrato, contratosDoParceiro,
    pode_editar: permite(u.perfil, "com.crm", "alterar"), ve_contrato: permite(u.perfil, "jur.contratos", "ver_todas") || ["comercial", "presidencia", "admin", "juridico"].includes(u.perfil) };
}

async function historico(c: PoolClient, u: Usuario, id: string, acao: string, de: string | null, para: string | null, alteracoes: object = {}, motivo: string | null = null) {
  await c.query("INSERT INTO com_historico (oportunidade_id, acao, de_etapa, para_etapa, alteracoes, motivo, usuario_id) VALUES ($1,$2,$3,$4,$5,$6,$7)",
    [id, acao, de, para, JSON.stringify(alteracoes), motivo, u.id]);
}
async function travar(c: PoolClient, u: Usuario, id: string) {
  if (!UUID.test(id)) throw new ErroCrm("Oportunidade não encontrada.");
  const o = (await c.query<{ id: string; etapa: Etapa; entidade_id: string; parceiro_id: string; contrato_id: string | null }>(
    "SELECT id, etapa, entidade_id, parceiro_id, contrato_id FROM com_oportunidades WHERE id = $1 FOR UPDATE", [id])).rows[0];
  if (!o || !(await idsEntidades(u)).includes(o.entidade_id)) throw new ErroCrm("Oportunidade não encontrada.");
  return o;
}

const opc = (max: number) => z.string().trim().max(max).optional().nullable().transform((v) => v || null);
const dataOpc = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable().or(z.literal("")).transform((v) => v || null);
export const OportunidadeEntrada = z.object({
  parceiro_id: z.string().uuid("Escolha o patrocinador (cadastro de parceiros)."),
  temporada: z.coerce.number().int().min(2000).max(2100),
  cota: opc(80), valor: z.union([z.literal(""), z.null(), z.undefined(), z.coerce.number().min(0).max(999_999_999)]).optional().transform((v) => (typeof v === "number" ? v : null)),
  contato_nome: opc(120), contato_email: opc(160), contato_telefone: opc(40), responsavel_id: z.string().uuid().optional().nullable().or(z.literal("")).transform((v) => v || null),
  proximo_passo: opc(500), data_retorno: dataOpc, observacoes: opc(4000),
});

export async function criarOportunidade(u: Usuario, d: z.infer<typeof OportunidadeEntrada>) {
  exigir(u, "incluir");
  const ents = await idsEntidades(u);
  return transaction(async (c) => {
    const ch = chaveOportunidade(d.parceiro_id, d.cota, d.temporada);
    const ja = (await c.query<{ id: string; numero: string }>("SELECT id, numero FROM com_oportunidades WHERE chave_dedup = $1", [ch])).rows[0];
    if (ja) throw new ErroCrm(`Já existe a oportunidade ${ja.numero} para este patrocinador, cota e temporada.`);
    const num = await proximoNumero(c, "OP", Number(hojeBR().iso.slice(0, 4)));
    const ent = (await c.query<{ id: string }>("SELECT id FROM entidades WHERE nome_curto = 'CRAC' AND id = ANY($1::uuid[])", [ents])).rows[0]?.id ?? ents[0];
    const r = (await c.query<{ id: string }>(
      `INSERT INTO com_oportunidades (numero, entidade_id, parceiro_id, temporada, cota, valor, contato_nome, contato_email, contato_telefone, responsavel_id, proximo_passo, data_retorno,
         observacoes, chave_dedup, criado_por) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING id`,
      [num, ent, d.parceiro_id, d.temporada, d.cota, d.valor, d.contato_nome, d.contato_email, d.contato_telefone, d.responsavel_id ?? u.id, d.proximo_passo, d.data_retorno, d.observacoes, ch, u.id])).rows[0];
    await historico(c, u, r.id, "criar", null, "prospeccao");
    return r.id;
  });
}

export async function atualizarOportunidade(u: Usuario, id: string, d: z.infer<typeof OportunidadeEntrada>) {
  exigir(u, "alterar");
  await transaction(async (c) => {
    const o = await travar(c, u, id);
    const ch = chaveOportunidade(o.parceiro_id, d.cota, d.temporada);
    const outra = (await c.query<{ numero: string }>("SELECT numero FROM com_oportunidades WHERE chave_dedup = $1 AND id <> $2", [ch, id])).rows[0];
    if (outra) throw new ErroCrm(`Já existe a oportunidade ${outra.numero} com esta cota e temporada.`);
    const antes = (await c.query("SELECT cota, temporada, valor::float valor, contato_nome, contato_email, contato_telefone, responsavel_id, proximo_passo, to_char(data_retorno,'YYYY-MM-DD') data_retorno, observacoes FROM com_oportunidades WHERE id = $1", [id])).rows[0];
    await c.query(
      `UPDATE com_oportunidades SET temporada=$2, cota=$3, valor=$4, contato_nome=$5, contato_email=$6, contato_telefone=$7, responsavel_id=$8, proximo_passo=$9, data_retorno=$10,
         observacoes=$11, chave_dedup=$12, atualizado_em=now() WHERE id=$1`,
      [id, d.temporada, d.cota, d.valor, d.contato_nome, d.contato_email, d.contato_telefone, d.responsavel_id, d.proximo_passo, d.data_retorno, d.observacoes, ch]);
    const alt: Record<string, [unknown, unknown]> = {};
    for (const k of Object.keys(antes)) { const novo = (d as Record<string, unknown>)[k] ?? null; if (String(antes[k] ?? "") !== String(novo ?? "")) alt[k] = [antes[k], novo]; }
    await historico(c, u, id, "editar", null, null, alt);
  });
}

export async function mudarEtapa(u: Usuario, id: string, etapa: Etapa, motivo: string | null) {
  exigir(u, "alterar");
  if (!ETAPAS[etapa]) throw new ErroCrm("Etapa inválida.");
  await transaction(async (c) => {
    const o = await travar(c, u, id);
    if (o.etapa === etapa) return;
    if (etapa === "perdido" && (!motivo || motivo.trim().length < 3)) throw new ErroCrm("Informe o motivo da perda.");
    if (etapa === "contratado" && !o.contrato_id) throw new ErroCrm("Para marcar como contratado, vincule o contrato de patrocínio assinado.");
    if (etapa === "contratado") {
      const k = (await c.query<{ status: string }>("SELECT status FROM jur_contratos WHERE id = $1", [o.contrato_id])).rows[0];
      if (!["assinado", "vigente", "encerrado"].includes(k?.status)) throw new ErroCrm("O contrato vinculado ainda não foi assinado.");
    }
    await c.query("UPDATE com_oportunidades SET etapa = $2, motivo_perda = $3, atualizado_em = now() WHERE id = $1", [id, etapa, etapa === "perdido" ? motivo!.trim().slice(0, 500) : null]);
    await historico(c, u, id, "etapa", o.etapa, etapa, {}, motivo);
  });
}

export async function vincularContrato(u: Usuario, id: string, contratoId: string | null) {
  exigir(u, "alterar");
  await transaction(async (c) => {
    const o = await travar(c, u, id);
    if (contratoId) {
      const k = (await c.query<{ numero: string; status: string }>(
        `SELECT k.numero, k.status FROM jur_contratos k JOIN jur_tipos t ON t.id = k.tipo_id JOIN jur_partes jp ON jp.contrato_id = k.id
         WHERE k.id = $1 AND t.codigo = 'patrocinio' AND k.especie = 'contrato' AND jp.parceiro_id = $2`, [contratoId, o.parceiro_id])).rows[0];
      if (!k) throw new ErroCrm("Escolha um contrato de patrocínio deste patrocinador.");
      const outra = (await c.query<{ numero: string }>("SELECT numero FROM com_oportunidades WHERE contrato_id = $1 AND id <> $2", [contratoId, id])).rows[0];
      if (outra) throw new ErroCrm(`Este contrato já está na oportunidade ${outra.numero}.`);
      await c.query("UPDATE com_oportunidades SET contrato_id = $2, etapa = CASE WHEN $3 THEN 'contratado' ELSE etapa END, atualizado_em = now() WHERE id = $1",
        [id, contratoId, ["assinado", "vigente", "encerrado"].includes(k.status)]);
      await historico(c, u, id, "vincular_contrato", o.etapa, ["assinado", "vigente", "encerrado"].includes(k.status) ? "contratado" : o.etapa, { contrato: k.numero });
    } else {
      await c.query("UPDATE com_oportunidades SET contrato_id = NULL, atualizado_em = now() WHERE id = $1", [id]);
      await historico(c, u, id, "desvincular_contrato", o.etapa, o.etapa);
    }
  });
}

export async function adicionarProposta(u: Usuario, id: string, d: { valor: number; enviada_em: string; validade: string | null; descricao: string | null }) {
  exigir(u, "alterar");
  await transaction(async (c) => {
    const o = await travar(c, u, id);
    const v = (await c.query<{ n: number }>("SELECT COALESCE(MAX(versao), 0) + 1 n FROM com_propostas WHERE oportunidade_id = $1", [id])).rows[0].n;
    await c.query("UPDATE com_propostas SET status = 'substituida' WHERE oportunidade_id = $1 AND status = 'enviada'", [id]);
    await c.query("INSERT INTO com_propostas (oportunidade_id, versao, valor, enviada_em, validade, descricao, criado_por) VALUES ($1,$2,$3,$4,$5,$6,$7)",
      [id, v, d.valor, d.enviada_em, d.validade, d.descricao, u.id]);
    const etapa = ["prospeccao", "contato"].includes(o.etapa) ? "proposta" : o.etapa;
    await c.query("UPDATE com_oportunidades SET valor = $2, etapa = $3, atualizado_em = now() WHERE id = $1", [id, d.valor, etapa]);
    await historico(c, u, id, "proposta", o.etapa, etapa, { versao: v, valor: d.valor });
  });
}
export async function decidirProposta(u: Usuario, id: string, propostaId: string, status: "aceita" | "recusada") {
  exigir(u, "alterar");
  await transaction(async (c) => {
    const o = await travar(c, u, id);
    const p = (await c.query<{ versao: number }>("UPDATE com_propostas SET status = $3 WHERE id = $2 AND oportunidade_id = $1 AND status = 'enviada' RETURNING versao", [id, propostaId, status])).rows[0];
    if (!p) throw new ErroCrm("Proposta não encontrada ou já decidida.");
    const etapa = status === "aceita" && ETAPAS[o.etapa].aberta ? "negociacao" : o.etapa;
    if (etapa !== o.etapa) await c.query("UPDATE com_oportunidades SET etapa = $2, atualizado_em = now() WHERE id = $1", [id, etapa]);
    await historico(c, u, id, `proposta_${status}`, o.etapa, etapa, { versao: p.versao });
  });
}
export async function adicionarTarefa(u: Usuario, id: string, d: { descricao: string; prazo: string | null; responsavel_id: string | null }) {
  exigir(u, "alterar");
  await transaction(async (c) => {
    await travar(c, u, id);
    await c.query("INSERT INTO com_tarefas (oportunidade_id, descricao, prazo, responsavel_id, criado_por) VALUES ($1,$2,$3,$4,$5)", [id, d.descricao, d.prazo, d.responsavel_id ?? u.id, u.id]);
    await historico(c, u, id, "tarefa", null, null, { tarefa: d.descricao });
  });
}
export async function concluirTarefa(u: Usuario, id: string, tarefaId: string) {
  exigir(u, "alterar");
  await transaction(async (c) => {
    await travar(c, u, id);
    const t = (await c.query<{ descricao: string }>("UPDATE com_tarefas SET concluida_em = now(), concluida_por = $3 WHERE id = $2 AND oportunidade_id = $1 AND concluida_em IS NULL RETURNING descricao", [id, tarefaId, u.id])).rows[0];
    if (t) await historico(c, u, id, "tarefa_concluida", null, null, { tarefa: t.descricao });
  });
}
export async function adicionarContrapartida(u: Usuario, id: string, d: { descricao: string; quantidade: string | null; prazo: string | null }) {
  exigir(u, "alterar");
  await transaction(async (c) => {
    await travar(c, u, id);
    const r = await c.query("INSERT INTO com_contrapartidas (oportunidade_id, descricao, quantidade, prazo, criado_por) VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING", [id, d.descricao, d.quantidade, d.prazo, u.id]);
    if (!r.rowCount) throw new ErroCrm("Essa contrapartida já está na lista.");
    await historico(c, u, id, "contrapartida", null, null, { contrapartida: d.descricao });
  });
}
export async function atualizarContrapartida(u: Usuario, id: string, cpId: string, status: "prevista" | "em_execucao" | "entregue" | "cancelada", evidencia: string | null) {
  exigir(u, "alterar");
  await transaction(async (c) => {
    await travar(c, u, id);
    if (status === "entregue" && (!evidencia || evidencia.trim().length < 3)) throw new ErroCrm("Informe a evidência da entrega (foto, link, relatório).");
    const r = (await c.query<{ descricao: string }>(
      `UPDATE com_contrapartidas SET status = $3, evidencia = COALESCE($4, evidencia), entregue_em = CASE WHEN $3 = 'entregue' THEN (now() AT TIME ZONE 'America/Sao_Paulo')::date ELSE NULL END
       WHERE id = $2 AND oportunidade_id = $1 RETURNING descricao`, [id, cpId, status, evidencia?.trim().slice(0, 500) || null])).rows[0];
    if (!r) throw new ErroCrm("Contrapartida não encontrada.");
    await historico(c, u, id, "contrapartida_status", null, null, { contrapartida: r.descricao, status });
  });
}

/** Ao assinar um contrato de patrocínio ligado a uma oportunidade, ela passa a "contratado" (chamado pelo jurídico). */
export async function sincronizarContratoAssinado(c: PoolClient, u: Usuario, contratoId: string) {
  const r = await c.query<{ id: string; etapa: string }>("SELECT id, etapa FROM com_oportunidades WHERE contrato_id = $1 AND etapa <> 'contratado' FOR UPDATE", [contratoId]);
  for (const o of r.rows) {
    await c.query("UPDATE com_oportunidades SET etapa = 'contratado', atualizado_em = now() WHERE id = $1", [o.id]);
    await historico(c, u, o.id, "contrato_assinado", o.etapa, "contratado");
  }
}

// ---------------------------------------------------------------- painel

/**
 * Valores do painel, cada um com a sua fonte: em negociação (oportunidades abertas, valor estimado),
 * contratado (contratos de patrocínio assinados no período, pelo valor do título quando ativado, que já
 * reflete aditivos e distrato), a receber (parcelas em aberto com vencimento no período) e recebido
 * (baixas financeiras no período, sem estornos).
 */
export async function painel(u: Usuario, f: { de: string; ate: string; temporada: number | null }) {
  exigir(u, "ver");
  const ents = await idsEntidades(u);
  const neg = await one<{ v: number; n: number }>(
    `SELECT COALESCE(SUM(valor), 0)::float v, COUNT(*)::int n FROM com_oportunidades WHERE etapa IN ('prospeccao','contato','proposta','negociacao') AND entidade_id = ANY($1::uuid[])
       AND ($2::int IS NULL OR temporada = $2)`, [ents, f.temporada]);
  const porEtapa = await query<{ etapa: Etapa; v: number; n: number }>(
    `SELECT etapa, COALESCE(SUM(valor), 0)::float v, COUNT(*)::int n FROM com_oportunidades WHERE entidade_id = ANY($1::uuid[]) AND ($2::int IS NULL OR temporada = $2) GROUP BY etapa`, [ents, f.temporada]);
  const contratos = await query<{ id: string; numero: string; parceiro: string; data_assinatura: string; valor: number; fonte: string }>(
    `SELECT k.id, k.numero, (SELECT COALESCE(pa.nome_fantasia, pa.nome) FROM jur_partes jp JOIN parceiros pa ON pa.id = jp.parceiro_id WHERE jp.contrato_id = k.id ORDER BY jp.ordem LIMIT 1) parceiro,
            to_char(k.data_assinatura,'YYYY-MM-DD') data_assinatura, COALESCE(t.valor_total, k.valor_total)::float valor, CASE WHEN t.id IS NULL THEN 'contrato' ELSE 'título ' || t.numero END fonte
     FROM jur_contratos k JOIN jur_tipos tp ON tp.id = k.tipo_id LEFT JOIN fin_titulos t ON t.id = k.titulo_id AND t.cancelado_em IS NULL
     WHERE tp.codigo = 'patrocinio' AND k.especie = 'contrato' AND k.status IN ('assinado','vigente','encerrado','distratado')
       AND k.data_assinatura BETWEEN $2 AND $3 AND k.entidade_id = ANY($1::uuid[]) ORDER BY k.data_assinatura`, [ents, f.de, f.ate]);
  const titulosPat = `SELECT t.id FROM fin_titulos t JOIN jur_contratos k ON k.titulo_id = t.id AND k.especie = 'contrato' JOIN jur_tipos tp ON tp.id = k.tipo_id
                      WHERE tp.codigo = 'patrocinio' AND t.cancelado_em IS NULL AND t.entidade_id = ANY($1::uuid[])`;
  const aReceber = await query<{ titulo: string; numero: number; vencimento: string; saldo: number; contrato: string }>(
    `SELECT t.numero titulo, p.numero, to_char(p.vencimento,'YYYY-MM-DD') vencimento, k.numero contrato,
            (p.valor - COALESCE((SELECT SUM(b.valor) FROM fin_baixas b WHERE b.parcela_id = p.id AND b.estornada_em IS NULL), 0))::float saldo
     FROM fin_parcelas p JOIN fin_titulos t ON t.id = p.titulo_id JOIN jur_contratos k ON k.titulo_id = t.id AND k.especie = 'contrato'
     WHERE t.id IN (${titulosPat}) AND p.vencimento BETWEEN $2 AND $3
       AND p.valor > COALESCE((SELECT SUM(b.valor) FROM fin_baixas b WHERE b.parcela_id = p.id AND b.estornada_em IS NULL), 0)
     ORDER BY p.vencimento`, [ents, f.de, f.ate]);
  const recebido = await query<{ titulo: string; data_baixa: string; valor: number; contrato: string }>(
    `SELECT t.numero titulo, to_char(b.data_baixa,'YYYY-MM-DD') data_baixa, b.valor::float valor, k.numero contrato
     FROM fin_baixas b JOIN fin_parcelas p ON p.id = b.parcela_id JOIN fin_titulos t ON t.id = p.titulo_id JOIN jur_contratos k ON k.titulo_id = t.id AND k.especie = 'contrato'
     WHERE t.id IN (${titulosPat}) AND b.estornada_em IS NULL AND b.data_baixa BETWEEN $2 AND $3 ORDER BY b.data_baixa`, [ents, f.de, f.ate]);
  const soma = (xs: { valor?: number; saldo?: number }[], k: "valor" | "saldo") => Math.round(xs.reduce((a, x) => a + (x[k] ?? 0), 0) * 100) / 100;
  return {
    negociacao: { valor: neg?.v ?? 0, qtd: neg?.n ?? 0 }, porEtapa, contratos, contratado: soma(contratos, "valor"),
    aReceber, aReceberTotal: soma(aReceber, "saldo"), recebido, recebidoTotal: soma(recebido, "valor"),
  };
}

export async function pendenciasCrm(u: Usuario) {
  if (!permite(u.perfil, "com.crm", "alterar")) return null;
  const hoje = hojeBR().iso;
  return one<{ retornos: number; tarefas: number; contrapartidas: number }>(
    `SELECT (SELECT COUNT(*) FROM com_oportunidades WHERE etapa IN ('prospeccao','contato','proposta','negociacao') AND data_retorno <= $1
               AND (responsavel_id = $2 OR responsavel_id IS NULL))::int retornos,
            (SELECT COUNT(*) FROM com_tarefas WHERE concluida_em IS NULL AND prazo <= $1 AND responsavel_id = $2)::int tarefas,
            (SELECT COUNT(*) FROM com_contrapartidas WHERE status IN ('prevista','em_execucao') AND prazo <= $1)::int contrapartidas`, [hoje, u.id]);
}

export const opcoesOportunidade = async () => ({
  parceiros: await query<{ id: string; nome: string }>("SELECT id, COALESCE(nome_fantasia, nome) nome FROM parceiros WHERE ativo ORDER BY 2"),
  usuarios: await query<{ id: string; nome: string }>("SELECT id, nome FROM usuarios WHERE ativo AND perfil IN ('comercial','presidencia','admin') ORDER BY nome"),
});
