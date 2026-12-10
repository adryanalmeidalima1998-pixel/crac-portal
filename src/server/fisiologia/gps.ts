import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import { one, query, transaction } from "../db";
import type { Usuario } from "../auth";
import { lerCatapult, type ArquivoGps } from "@/lib/fisiologia/catapult";
import { acumular, destaques, PERIODOS, TIPOS_SESSAO, type Metrica } from "@/lib/fisiologia/regras";
import { ErroFis, UUID, equipesFis, exigirFis, guardarApelido, historicoFis, sugerirAtletas, type Sugestao } from "./comum";

export const hashDe = (texto: string) => createHash("sha256").update(texto.replace(/^﻿/, "").replace(/\r\n?/g, "\n").trim()).digest("hex");

export const PreviaGps = z.object({
  equipe_id: z.string().uuid("Escolha a equipe."),
  tipo: z.enum(TIPOS_SESSAO, { message: "Escolha o tipo da sessão." }),
  periodo: z.enum(PERIODOS, { message: "Escolha o período." }),
  data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable().or(z.literal("")).transform((v) => v || null),
  titulo: z.string().trim().max(160).optional().nullable().transform((v) => v || null),
});

/**
 * Primeira etapa da importação: confere o arquivo e guarda a prévia. O mesmo arquivo (mesmo conteúdo, mesmo
 * que com outro nome) não entra de novo: a reimportação aponta a sessão que já existe.
 */
export async function previaGps(u: Usuario, arquivoNome: string, texto: string, d: z.infer<typeof PreviaGps>) {
  exigirFis(u, "importar", "Importar GPS: só fisiologia, saúde e administrador.");
  if (!texto.trim()) throw new ErroFis("Arquivo vazio.");
  if (texto.length > 5_000_000) throw new ErroFis("Arquivo grande demais (até 5 MB).");
  if (!(await equipesFis(u)).some((e) => e.id === d.equipe_id)) throw new ErroFis("Equipe não encontrada.");
  const a = lerCatapult(texto);
  if ("erro" in a) throw new ErroFis(a.erro);
  const data = d.data ?? a.data;
  if (!data) throw new ErroFis("O arquivo não traz a data da sessão: informe a data.");
  const hash = hashDe(texto);
  const ja = (await query<{ id: string; titulo: string; data: string }>("SELECT id, titulo, data::text data FROM fis_sessoes WHERE arquivo_hash = $1", [hash]))[0];
  if (ja) throw new ErroFis(`Este arquivo já foi importado: sessão "${ja.titulo}" de ${ja.data.split("-").reverse().join("/")}. Nada foi duplicado.`);
  const titulo = d.titulo ?? `${d.tipo.toUpperCase()} ${data.split("-").reverse().join("/")}`;
  const r = await one<{ id: string }>(
    "INSERT INTO fis_importacoes (tipo, arquivo_nome, arquivo_hash, conteudo, parametros, criado_por) VALUES ('gps',$1,$2,$3,$4,$5) RETURNING id",
    [arquivoNome.slice(0, 200), hash, texto, JSON.stringify({ ...d, data, titulo }), u.id]);
  return r!.id;
}

type Importacao = { id: string; tipo: string; arquivo_nome: string | null; arquivo_hash: string; conteudo: string; status: string; parametros: { equipe_id: string; tipo: string; periodo: string; data: string; titulo: string }; resultado: { sessao_id?: string } | null };

export async function obterPreviaGps(u: Usuario, id: string) {
  exigirFis(u, "importar", "Importar GPS: só fisiologia, saúde e administrador.");
  if (!UUID.test(id)) throw new ErroFis("Importação não encontrada.");
  const imp = (await query<Importacao>("SELECT * FROM fis_importacoes WHERE id = $1 AND tipo = 'gps'", [id]))[0];
  if (!imp) throw new ErroFis("Importação não encontrada.");
  const a = lerCatapult(imp.conteudo) as ArquivoGps;
  const totais = a.linhas.filter((l) => l.bloco === "");
  const nomes = [...new Set(totais.map((l) => l.nome))];
  const sug = await sugerirAtletas(nomes);
  const equipe = (await query<{ nome: string }>("SELECT nome FROM fut_equipes WHERE id = $1", [imp.parametros.equipe_id]))[0]?.nome ?? "";
  const [sessoes, jogos] = await Promise.all([
    query<{ id: string; rotulo: string }>(
      "SELECT id, COALESCE(to_char(horario,'HH24:MI') || ' ', '') || COALESCE(valencia, tipo) || COALESCE(' · ' || objetivo, '') rotulo FROM fut_sessoes WHERE equipe_id = $1 AND data = $2 AND status <> 'cancelada' ORDER BY horario",
      [imp.parametros.equipe_id, imp.parametros.data]),
    query<{ id: string; rotulo: string }>("SELECT id, 'x ' || adversario rotulo FROM fut_jogos WHERE equipe_id = $1 AND data = $2", [imp.parametros.equipe_id, imp.parametros.data]),
  ]);
  return {
    imp: { id: imp.id, status: imp.status, arquivo: imp.arquivo_nome, ...imp.parametros, equipe, sessao_id: imp.resultado?.sessao_id ?? null },
    formato: a.formato, goleiros: a.goleiros, blocos: a.blocos,
    linhas: nomes.map((n) => ({ nome: n, posicao: totais.find((l) => l.nome === n)?.posicao ?? "", distancia: totais.find((l) => l.nome === n)?.distancia ?? 0, ...(sug.get(n) as Sugestao) })),
    sessoes, jogos,
  };
}

/**
 * Segunda etapa: com cada nome ligado a um atleta (ou ignorado), cria a sessão e as linhas por atleta e bloco.
 * Confirmar de novo a mesma prévia devolve a sessão já criada; o mesmo arquivo por outra prévia é recusado.
 */
export async function confirmarGps(u: Usuario, id: string, mapa: Record<string, string>, vinculo: { fut_sessao_id?: string | null; fut_jogo_id?: string | null }) {
  exigirFis(u, "importar", "Importar GPS: só fisiologia, saúde e administrador.");
  if (!UUID.test(id)) throw new ErroFis("Importação não encontrada.");
  const p = await obterPreviaGps(u, id);
  return transaction(async (c) => {
    const imp = (await c.query<Importacao>("SELECT * FROM fis_importacoes WHERE id = $1 FOR UPDATE", [id])).rows[0];
    if (imp.status === "confirmada") return { sessao_id: imp.resultado!.sessao_id!, repetido: true };
    if (imp.status !== "previa") throw new ErroFis("Esta prévia foi descartada. Importe o arquivo de novo.");
    const ja = (await c.query<{ titulo: string }>("SELECT titulo FROM fis_sessoes WHERE arquivo_hash = $1", [imp.arquivo_hash])).rows[0];
    if (ja) throw new ErroFis(`Este arquivo já foi importado na sessão "${ja.titulo}". Nada foi duplicado.`);
    const alvo = new Map<string, number>();
    const usados = new Map<number, string>();
    for (const l of p.linhas) {
      const v = String(mapa[l.nome] ?? (l.atleta_id ?? ""));
      if (v === "ignorar") continue;
      const aid = Number(v);
      if (!Number.isInteger(aid) || aid <= 0) throw new ErroFis(`Escolha o atleta de "${l.nome}" ou marque para ignorar.`);
      if (usados.has(aid)) throw new ErroFis(`"${l.nome}" e "${usados.get(aid)}" apontam para o mesmo atleta.`);
      usados.set(aid, l.nome);
      alvo.set(l.nome, aid);
    }
    if (!alvo.size) throw new ErroFis("Nenhum atleta vinculado: nada a importar.");
    const existe = (await c.query<{ id: number }>("SELECT id FROM squad WHERE id = ANY($1::int[])", [[...alvo.values()]])).rows.length;
    if (existe !== alvo.size) throw new ErroFis("Atleta não encontrado no elenco.");
    const fs = vinculo.fut_sessao_id && p.sessoes.some((s) => s.id === vinculo.fut_sessao_id) ? vinculo.fut_sessao_id : null;
    const fj = vinculo.fut_jogo_id && p.jogos.some((s) => s.id === vinculo.fut_jogo_id) ? vinculo.fut_jogo_id : null;
    const a = lerCatapult(imp.conteudo) as ArquivoGps;
    const sid = (await c.query<{ id: string }>(
      `INSERT INTO fis_sessoes (equipe_id, data, tipo, periodo, titulo, fut_sessao_id, fut_jogo_id, goleiros, formato, blocos, arquivo_hash, importacao_id, criado_por)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id`,
      [imp.parametros.equipe_id, imp.parametros.data, a.goleiros ? "Goleiros" : imp.parametros.tipo, imp.parametros.periodo, imp.parametros.titulo, fs, fj,
        a.goleiros, a.formato, a.blocos, imp.arquivo_hash, id, u.id])).rows[0].id;
    let n = 0;
    for (const l of a.linhas) {
      const aid = alvo.get(l.nome);
      if (!aid) continue;
      await c.query(
        `INSERT INTO fis_gps (sessao_id, atleta_id, nome_origem, posicao_origem, bloco, distancia, hsr, sprint, n_sprints, aceleracoes, desaceleracoes, vel_max, duracao_min, extras)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) ON CONFLICT (sessao_id, atleta_id, bloco) DO NOTHING`,
        [sid, aid, l.nome.slice(0, 160), l.posicao.slice(0, 60) || null, l.bloco.slice(0, 120), l.distancia, l.hsr, l.sprint, Math.round(l.n_sprints), Math.round(l.aceleracoes),
          Math.round(l.desaceleracoes), Math.min(l.vel_max, 999), l.duracao_min, l.extras ? JSON.stringify(l.extras) : null]);
      if (l.bloco === "") n++;
    }
    for (const l of p.linhas) if (alvo.has(l.nome) && l.como !== "nome") await guardarApelido(c, u, l.nome, alvo.get(l.nome)!, "gps");
    const ignorados = p.linhas.filter((l) => !alvo.has(l.nome)).map((l) => l.nome);
    await c.query("UPDATE fis_importacoes SET status = 'confirmada', confirmado_em = now(), resultado = $2 WHERE id = $1",
      [id, JSON.stringify({ sessao_id: sid, atletas: n, ignorados })]);
    await historicoFis(c, u, "sessao", sid, "importar", { arquivo: imp.arquivo_nome, atletas: n, ignorados, equipe: imp.parametros.equipe_id, data: imp.parametros.data });
    return { sessao_id: sid, repetido: false };
  });
}

export async function descartarPrevia(u: Usuario, id: string) {
  exigirFis(u, "importar");
  if (!UUID.test(id)) throw new ErroFis("Importação não encontrada.");
  await query("UPDATE fis_importacoes SET status = 'descartada', conteudo = '' WHERE id = $1 AND status = 'previa'", [id]);
}

/** Exclui a sessão importada (e as linhas). A importação vira descartada, e o arquivo pode entrar de novo. */
export async function excluirSessaoGps(u: Usuario, id: string, motivo: string) {
  exigirFis(u, "importar");
  if (motivo.trim().length < 5) throw new ErroFis("Explique o motivo da exclusão.");
  const s = await obterSessaoGps(u, id);
  await transaction(async (c) => {
    await c.query("DELETE FROM fis_sessoes WHERE id = $1", [id]);
    if (s.sessao.importacao_id) await c.query("UPDATE fis_importacoes SET status = 'descartada', conteudo = '' WHERE id = $1", [s.sessao.importacao_id]);
    await historicoFis(c, u, "sessao", id, "excluir", { titulo: s.sessao.titulo, data: s.sessao.data, motivo: motivo.trim() });
  });
}

// ---------------------------------------------------------------- consultas

export type SessaoGps = {
  id: string; equipe_id: string; equipe: string; data: string; tipo: string; periodo: string; titulo: string; goleiros: boolean; blocos: string[];
  atletas: number; distancia_media: number; fut_sessao_id: string | null; fut_jogo_id: string | null; importacao_id: string | null; criado_em: string;
};
const COLS_SESSAO = `s.id, s.equipe_id, e.nome equipe, s.data::text data, s.tipo, s.periodo, s.titulo, s.goleiros, s.blocos, s.fut_sessao_id, s.fut_jogo_id, s.importacao_id,
  to_char(s.criado_em AT TIME ZONE 'America/Sao_Paulo','DD/MM/YYYY HH24:MI') criado_em,
  (SELECT count(*)::int FROM fis_gps g WHERE g.sessao_id = s.id AND g.bloco = '') atletas,
  COALESCE((SELECT round(avg(g.distancia))::float FROM fis_gps g WHERE g.sessao_id = s.id AND g.bloco = ''), 0) distancia_media`;

export async function listarSessoesGps(u: Usuario, f: { equipe?: string | null; de?: string | null; ate?: string | null; limite?: number } = {}) {
  const eqs = (await equipesFis(u)).map((e) => e.id);
  const p: unknown[] = [eqs];
  const w = ["s.equipe_id = ANY($1::uuid[])"];
  if (f.equipe && eqs.includes(f.equipe)) { p.push(f.equipe); w.push(`s.equipe_id = $${p.length}`); }
  if (f.de) { p.push(f.de); w.push(`s.data >= $${p.length}`); }
  if (f.ate) { p.push(f.ate); w.push(`s.data <= $${p.length}`); }
  p.push(f.limite ?? 200);
  return query<SessaoGps>(`SELECT ${COLS_SESSAO} FROM fis_sessoes s JOIN fut_equipes e ON e.id = s.equipe_id WHERE ${w.join(" AND ")} ORDER BY s.data DESC, s.criado_em DESC LIMIT $${p.length}`, p);
}

export type LinhaSessao = { atleta_id: number; nome: string; posicao: string | null; bloco: string; duracao_min: number | null; extras: Record<string, number> | null } & Record<Metrica, number>;
export async function obterSessaoGps(u: Usuario, id: string) {
  if (!UUID.test(id)) throw new ErroFis("Sessão não encontrada.");
  const eqs = (await equipesFis(u)).map((e) => e.id);
  const sessao = (await query<SessaoGps>(`SELECT ${COLS_SESSAO} FROM fis_sessoes s JOIN fut_equipes e ON e.id = s.equipe_id WHERE s.id = $1 AND s.equipe_id = ANY($2::uuid[])`, [id, eqs]))[0];
  if (!sessao) throw new ErroFis("Sessão não encontrada.");
  const linhas = await query<LinhaSessao>(
    `SELECT g.atleta_id, a.nome, COALESCE(a.posicao, g.posicao_origem) posicao, g.bloco, g.duracao_min::float duracao_min, g.extras,
            g.distancia::float distancia, g.hsr::float hsr, g.sprint::float sprint, g.n_sprints, g.aceleracoes, g.desaceleracoes, g.vel_max::float vel_max
     FROM fis_gps g JOIN squad a ON a.id = g.atleta_id WHERE g.sessao_id = $1 ORDER BY g.distancia DESC`, [id]);
  const vinculo = sessao.fut_sessao_id
    ? (await query<{ rotulo: string }>("SELECT COALESCE(valencia, tipo) || COALESCE(' · ' || objetivo, '') rotulo FROM fut_sessoes WHERE id = $1", [sessao.fut_sessao_id]))[0]?.rotulo ?? null
    : sessao.fut_jogo_id ? (await query<{ rotulo: string }>("SELECT 'Jogo x ' || adversario rotulo FROM fut_jogos WHERE id = $1", [sessao.fut_jogo_id]))[0]?.rotulo ?? null : null;
  const total = linhas.filter((l) => l.bloco === "");
  return { sessao, linhas, total, destaques: destaques(total), vinculo };
}

/** Acumulado do período por atleta (sessão inteira, sem goleiros, como o semanal do Guarani). */
export async function semanalGps(u: Usuario, f: { de: string; ate: string; equipe?: string | null; goleiros?: boolean }) {
  const eqs = (await equipesFis(u)).map((e) => e.id);
  const alvo = f.equipe && eqs.includes(f.equipe) ? [f.equipe] : eqs;
  const linhas = await query<{ sessao_id: string; atleta_id: number; nome: string; posicao: string | null } & Record<Metrica, number>>(
    `SELECT g.sessao_id, g.atleta_id, a.nome, a.posicao, g.distancia::float distancia, g.hsr::float hsr, g.sprint::float sprint, g.n_sprints, g.aceleracoes, g.desaceleracoes, g.vel_max::float vel_max
     FROM fis_gps g JOIN fis_sessoes s ON s.id = g.sessao_id JOIN squad a ON a.id = g.atleta_id
     WHERE g.bloco = '' AND s.data BETWEEN $1 AND $2 AND s.equipe_id = ANY($3::uuid[]) ${f.goleiros ? "" : "AND s.tipo <> 'Goleiros' AND NOT s.goleiros"}`,
    [f.de, f.ate, alvo]);
  const sessoes = new Set(linhas.map((l) => l.sessao_id)).size;
  return { atletas: acumular(linhas), sessoes };
}

/** Sessões de GPS do atleta (sessão inteira), das equipes visíveis. */
export async function gpsDoAtleta(u: Usuario, atletaId: number, limite = 30) {
  const eqs = (await equipesFis(u)).map((e) => e.id);
  return query<{ sessao_id: string; data: string; titulo: string; tipo: string; duracao_min: number | null } & Record<Metrica, number>>(
    `SELECT s.id sessao_id, s.data::text data, s.titulo, s.tipo, g.duracao_min::float duracao_min, g.distancia::float distancia, g.hsr::float hsr, g.sprint::float sprint,
            g.n_sprints, g.aceleracoes, g.desaceleracoes, g.vel_max::float vel_max
     FROM fis_gps g JOIN fis_sessoes s ON s.id = g.sessao_id WHERE g.atleta_id = $1 AND g.bloco = '' AND s.equipe_id = ANY($2::uuid[]) ORDER BY s.data DESC LIMIT $3`,
    [atletaId, eqs, limite]);
}

export async function previasAbertas(u: Usuario) {
  exigirFis(u, "importar");
  return query<{ id: string; tipo: string; arquivo_nome: string | null; criado_em: string }>(
    "SELECT id, tipo, arquivo_nome, to_char(criado_em AT TIME ZONE 'America/Sao_Paulo','DD/MM/YYYY HH24:MI') criado_em FROM fis_importacoes WHERE status = 'previa' ORDER BY criado_em DESC LIMIT 20");
}
