import "server-only";
import { z } from "zod";
import { one, query, transaction } from "../db";
import type { Usuario } from "../auth";
import { ErroFutebol, UUID, exigirEquipe, exigirFut, historicoFut, minhasEquipes, podeFut } from "./elenco";
import { addDias, rotuloMD } from "@/lib/futebol/microciclo";

/**
 * Programação esportiva (adaptada do microciclo do Guarani): sessões com blocos de exercício, jogos e
 * biblioteca. A sessão é o próprio registro da agenda: a agenda e a semana leem fut_sessoes e fut_jogos.
 */
const txt = (max: number) => z.string().trim().max(max).optional().nullable().transform((v) => v || null);
const min = z.union([z.literal(""), z.null(), z.undefined(), z.coerce.number().int().min(0).max(600)]).optional().transform((v) => (typeof v === "number" ? v : null));
const dia = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data.");
const hora = z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/).optional().nullable().or(z.literal("")).transform((v) => v || null);

export const SessaoEntrada = z.object({
  equipe_id: z.string().uuid("Escolha a equipe."),
  data: dia, horario: hora,
  tipo: z.enum(["campo", "goleiros"]).default("campo"),
  valencia: txt(40), objetivo: txt(500), local: txt(120),
  status: z.enum(["planejada", "realizada", "cancelada"]).default("planejada"),
  responsavel: txt(120), material: txt(1000), observacoes: txt(2000),
  blocos: z.array(z.object({
    exercicio_id: z.string().uuid().optional().nullable().or(z.literal("")).transform((v) => v || null),
    titulo: z.string().trim().min(2, "Dê um nome a cada exercício.").max(160),
    categoria: txt(60), fase: txt(60), minutos: min, espaco: txt(80), grupo: txt(80), descricao: txt(2000), realizado: min,
  })).max(40),
  chave_envio: z.string().uuid(),
});
export type SessaoEntrada = z.infer<typeof SessaoEntrada>;

export async function salvarSessao(u: Usuario, id: string | null, d: SessaoEntrada) {
  exigirFut(u, "programar", "Só a comissão técnica e o executivo programam sessões.");
  await exigirEquipe(u, d.equipe_id);
  return transaction(async (c) => {
    let sid = id;
    if (!sid) {
      const ja = (await c.query<{ id: string }>("SELECT id FROM fut_sessoes WHERE chave_envio = $1", [d.chave_envio])).rows[0];
      if (ja) return ja.id;
      sid = (await c.query<{ id: string }>(
        `INSERT INTO fut_sessoes (equipe_id, data, horario, tipo, valencia, objetivo, local, status, responsavel, material, observacoes, chave_envio, criado_por)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id`,
        [d.equipe_id, d.data, d.horario, d.tipo, d.valencia, d.objetivo, d.local, d.status, d.responsavel, d.material, d.observacoes, d.chave_envio, u.id])).rows[0].id;
    } else {
      if (!UUID.test(sid)) throw new ErroFutebol("Sessão não encontrada.");
      const a = (await c.query<{ equipe_id: string }>("SELECT equipe_id FROM fut_sessoes WHERE id = $1 FOR UPDATE", [sid])).rows[0];
      if (!a) throw new ErroFutebol("Sessão não encontrada.");
      await exigirEquipe(u, a.equipe_id); // não edita sessão de equipe que não vê
      await c.query(`UPDATE fut_sessoes SET equipe_id=$2, data=$3, horario=$4, tipo=$5, valencia=$6, objetivo=$7, local=$8, status=$9, responsavel=$10, material=$11,
                       observacoes=$12, atualizado_em=now() WHERE id=$1`,
        [sid, d.equipe_id, d.data, d.horario, d.tipo, d.valencia, d.objetivo, d.local, d.status, d.responsavel, d.material, d.observacoes]);
      await c.query("DELETE FROM fut_sessao_blocos WHERE sessao_id = $1", [sid]);
    }
    for (const [i, b] of d.blocos.entries())
      await c.query(`INSERT INTO fut_sessao_blocos (sessao_id, posicao, exercicio_id, titulo, categoria, fase, minutos, espaco, grupo, descricao, realizado)
                     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`, [sid, i, b.exercicio_id, b.titulo, b.categoria, b.fase, b.minutos, b.espaco, b.grupo, b.descricao, b.realizado]);
    await historicoFut(c, u, "sessao", sid!, id ? "editar" : "criar", { data: d.data, status: d.status, exercicios: d.blocos.length, minutos: d.blocos.reduce((a, b) => a + (b.minutos ?? 0), 0) });
    return sid!;
  });
}

export async function excluirSessao(u: Usuario, id: string) {
  exigirFut(u, "programar");
  await transaction(async (c) => {
    const s = (await c.query<{ equipe_id: string; status: string; data: string }>("SELECT equipe_id, status, to_char(data,'YYYY-MM-DD') data FROM fut_sessoes WHERE id = $1 FOR UPDATE", [id])).rows[0];
    if (!s) throw new ErroFutebol("Sessão não encontrada.");
    await exigirEquipe(u, s.equipe_id);
    if (s.status === "realizada") throw new ErroFutebol("Sessão realizada não é excluída: marque como cancelada, se for o caso.");
    await c.query("DELETE FROM fut_sessoes WHERE id = $1", [id]);
    await historicoFut(c, u, "sessao", id, "excluir", { data: s.data });
  });
}

export type Bloco = { exercicio_id: string | null; titulo: string; categoria: string | null; fase: string | null; minutos: number | null; espaco: string | null; grupo: string | null; descricao: string | null; realizado: number | null };
export type Sessao = {
  id: string; equipe_id: string; equipe: string; data: string; horario: string | null; tipo: "campo" | "goleiros"; valencia: string | null; objetivo: string | null; local: string | null;
  status: "planejada" | "realizada" | "cancelada"; responsavel: string | null; material: string | null; observacoes: string | null; blocos: Bloco[]; minutos: number;
};
const SQL_SESSAO = `
  SELECT s.id, s.equipe_id, e.nome equipe, to_char(s.data,'YYYY-MM-DD') data, to_char(s.horario,'HH24:MI') horario, s.tipo, s.valencia, s.objetivo, s.local, s.status,
         s.responsavel, s.material, s.observacoes,
         COALESCE((SELECT json_agg(json_build_object('exercicio_id', b.exercicio_id, 'titulo', b.titulo, 'categoria', b.categoria, 'fase', b.fase, 'minutos', b.minutos, 'espaco', b.espaco,
           'grupo', b.grupo, 'descricao', b.descricao, 'realizado', b.realizado) ORDER BY b.posicao) FROM fut_sessao_blocos b WHERE b.sessao_id = s.id), '[]') blocos,
         COALESCE((SELECT SUM(b.minutos) FROM fut_sessao_blocos b WHERE b.sessao_id = s.id), 0)::int minutos
  FROM fut_sessoes s JOIN fut_equipes e ON e.id = s.equipe_id`;

export async function obterSessao(u: Usuario, id: string) {
  if (!podeFut(u, "ver") || !UUID.test(id)) return null;
  const s = await one<Sessao>(`${SQL_SESSAO} WHERE s.id = $1`, [id]);
  if (!s || !(await minhasEquipes(u)).some((e) => e.id === s.equipe_id)) return null;
  return { ...s, pode_editar: podeFut(u, "programar") };
}

export const JogoEntrada = z.object({
  equipe_id: z.string().uuid("Escolha a equipe."), data: dia, horario: hora,
  adversario: z.string().trim().min(2, "Informe o adversário.").max(120),
  mando: z.enum(["casa", "fora", "neutro"]).default("casa"), competicao: txt(80), local: txt(120),
  status: z.enum(["agendado", "realizado", "adiado", "cancelado"]).default("agendado"),
  gols_pro: z.union([z.literal(""), z.null(), z.undefined(), z.coerce.number().int().min(0).max(50)]).optional().transform((v) => (typeof v === "number" ? v : null)),
  gols_contra: z.union([z.literal(""), z.null(), z.undefined(), z.coerce.number().int().min(0).max(50)]).optional().transform((v) => (typeof v === "number" ? v : null)),
  chave_envio: z.string().uuid(),
});
export async function salvarJogo(u: Usuario, id: string | null, d: z.infer<typeof JogoEntrada>) {
  exigirFut(u, "programar", "Só a comissão técnica e o executivo cadastram jogos.");
  await exigirEquipe(u, d.equipe_id);
  if ((d.gols_pro == null) !== (d.gols_contra == null)) throw new ErroFutebol("Informe o placar completo (pró e contra) ou nenhum.");
  if (d.gols_pro != null && d.status !== "realizado") throw new ErroFutebol("Placar só para jogo realizado.");
  return transaction(async (c) => {
    let jid = id;
    if (!jid) {
      const ja = (await c.query<{ id: string }>("SELECT id FROM fut_jogos WHERE chave_envio = $1", [d.chave_envio])).rows[0];
      if (ja) return ja.id;
      jid = (await c.query<{ id: string }>(
        `INSERT INTO fut_jogos (equipe_id, data, horario, adversario, mando, competicao, local, status, gols_pro, gols_contra, chave_envio, criado_por)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`,
        [d.equipe_id, d.data, d.horario, d.adversario, d.mando, d.competicao, d.local, d.status, d.gols_pro, d.gols_contra, d.chave_envio, u.id])).rows[0].id;
    } else {
      const a = (await c.query<{ equipe_id: string; data:string }>("SELECT equipe_id,data::text FROM fut_jogos WHERE id = $1 FOR UPDATE", [jid])).rows[0];
      if (!a) throw new ErroFutebol("Jogo não encontrado.");
      await exigirEquipe(u, a.equipe_id);
      if((a.equipe_id!==d.equipe_id||a.data!==d.data)&&(await c.query("SELECT 1 FROM fut_jogo_atletas WHERE jogo_id=$1 LIMIT 1",[jid])).rowCount)throw new ErroFutebol("O jogo já possui minutagem vinculada. Não altere data ou equipe sem revisar os registros.");
      await c.query(`UPDATE fut_jogos SET equipe_id=$2, data=$3, horario=$4, adversario=$5, mando=$6, competicao=$7, local=$8, status=$9, gols_pro=$10, gols_contra=$11 WHERE id=$1`,
        [jid, d.equipe_id, d.data, d.horario, d.adversario, d.mando, d.competicao, d.local, d.status, d.gols_pro, d.gols_contra]);
    }
    await historicoFut(c, u, "jogo", jid!, id ? "editar" : "criar", { data: d.data, adversario: d.adversario, status: d.status });
    return jid!;
  });
}
export type Jogo = { id: string; equipe_id: string; equipe: string; data: string; horario: string | null; adversario: string; mando: string; competicao: string | null; local: string | null;
  status: string; gols_pro: number | null; gols_contra: number | null };
const SQL_JOGO = `SELECT j.id, j.equipe_id, e.nome equipe, to_char(j.data,'YYYY-MM-DD') data, to_char(j.horario,'HH24:MI') horario, j.adversario, j.mando, j.competicao, j.local, j.status,
  j.gols_pro, j.gols_contra FROM fut_jogos j JOIN fut_equipes e ON e.id = j.equipe_id`;
export async function obterJogo(u: Usuario, id: string) {
  if (!podeFut(u, "ver") || !UUID.test(id)) return null;
  const j = await one<Jogo>(`${SQL_JOGO} WHERE j.id = $1`, [id]);
  if (!j || !(await minhasEquipes(u)).some((e) => e.id === j.equipe_id)) return null;
  return { ...j, pode_editar: podeFut(u, "programar") };
}

/**
 * Agenda das equipes visíveis num intervalo: sessões e jogos (os mesmos registros da programação), com o
 * rótulo MD de cada dia em relação aos jogos da própria equipe.
 */
export async function agenda(u: Usuario, f: { equipe?: string | null; de: string; ate: string }) {
  const eqs = await minhasEquipes(u);
  const ids = f.equipe ? eqs.filter((e) => e.id === f.equipe).map((e) => e.id) : eqs.map((e) => e.id);
  if (!ids.length) return { equipes: eqs, sessoes: [] as Sessao[], jogos: [] as Jogo[], md: {} as Record<string, Record<string, string>> };
  const [sessoes, jogos, jogosMd] = await Promise.all([
    query<Sessao>(`${SQL_SESSAO} WHERE s.equipe_id = ANY($1::uuid[]) AND s.data BETWEEN $2 AND $3 ORDER BY s.data, s.horario NULLS LAST, s.tipo`, [ids, f.de, f.ate]),
    query<Jogo>(`${SQL_JOGO} WHERE j.equipe_id = ANY($1::uuid[]) AND j.data BETWEEN $2 AND $3 ORDER BY j.data, j.horario`, [ids, f.de, f.ate]),
    query<{ equipe_id: string; data: string }>("SELECT equipe_id, to_char(data,'YYYY-MM-DD') data FROM fut_jogos WHERE equipe_id = ANY($1::uuid[]) AND status <> 'cancelado' AND data BETWEEN $2 AND $3",
      [ids, addDias(f.de, -7), addDias(f.ate, 7)]),
  ]);
  const md: Record<string, Record<string, string>> = {};
  for (const id of ids) {
    const datas = jogosMd.filter((j) => j.equipe_id === id).map((j) => j.data);
    md[id] = {};
    for (let d = f.de; d <= f.ate; d = addDias(d, 1)) md[id][d] = rotuloMD(d, datas);
  }
  return { equipes: eqs, sessoes, jogos, md };
}

// ---------------------------------------------------------------- biblioteca de exercícios

export const ExercicioEntrada = z.object({
  equipe_id: z.string().uuid().optional().nullable().or(z.literal("")).transform((v) => v || null),
  tipo: z.enum(["campo", "goleiros"]).default("campo"),
  titulo: z.string().trim().min(2, "Dê um nome ao exercício.").max(160),
  categoria: txt(60), fase: txt(60), minutos: min, espaco: txt(80),
  jogadores: z.union([z.literal(""), z.null(), z.undefined(), z.coerce.number().int().min(0).max(60)]).optional().transform((v) => (typeof v === "number" ? v : null)),
  series: z.union([z.literal(""), z.null(), z.undefined(), z.coerce.number().int().min(0).max(60)]).optional().transform((v) => (typeof v === "number" ? v : null)),
  objetivo: txt(1000), descricao: txt(2000), regras: txt(2000),
  favorito: z.coerce.boolean().default(false), arquivado: z.coerce.boolean().default(false),
});
export async function salvarExercicio(u: Usuario, id: string | null, d: z.infer<typeof ExercicioEntrada>) {
  exigirFut(u, "programar", "Só a comissão técnica e o executivo mexem na biblioteca.");
  // Exercício de todas as equipes só para quem vê todas; a comissão salva na própria equipe.
  if (!d.equipe_id && !podeFut(u, "ver_todas")) {
    const minhas = await minhasEquipes(u);
    if (minhas.length !== 1) throw new ErroFutebol("Escolha a equipe do exercício.");
    d = { ...d, equipe_id: minhas[0].id };
  }
  if (d.equipe_id) await exigirEquipe(u, d.equipe_id);
  return transaction(async (c) => {
    let eid = id;
    if (eid) {
      const a = (await c.query<{ equipe_id: string | null }>("SELECT equipe_id FROM fut_exercicios WHERE id = $1 FOR UPDATE", [eid])).rows[0];
      if (!a) throw new ErroFutebol("Exercício não encontrado.");
      if (a.equipe_id) await exigirEquipe(u, a.equipe_id); else if (!podeFut(u, "ver_todas")) throw new ErroFutebol("Exercício de todas as equipes: só o executivo altera.");
      await c.query(`UPDATE fut_exercicios SET equipe_id=$2, tipo=$3, titulo=$4, categoria=$5, fase=$6, minutos=$7, espaco=$8, jogadores=$9, series=$10, objetivo=$11, descricao=$12,
                       regras=$13, favorito=$14, arquivado=$15, atualizado_em=now() WHERE id=$1`,
        [eid, d.equipe_id, d.tipo, d.titulo, d.categoria, d.fase, d.minutos, d.espaco, d.jogadores, d.series, d.objetivo, d.descricao, d.regras, d.favorito, d.arquivado]);
    } else {
      eid = (await c.query<{ id: string }>(
        `INSERT INTO fut_exercicios (equipe_id, tipo, titulo, categoria, fase, minutos, espaco, jogadores, series, objetivo, descricao, regras, favorito, criado_por)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING id`,
        [d.equipe_id, d.tipo, d.titulo, d.categoria, d.fase, d.minutos, d.espaco, d.jogadores, d.series, d.objetivo, d.descricao, d.regras, d.favorito, u.id])).rows[0].id;
    }
    await historicoFut(c, u, "exercicio", eid!, id ? "editar" : "criar", { titulo: d.titulo });
    return eid!;
  });
}
export type Exercicio = { id: string; equipe_id: string | null; equipe: string | null; tipo: "campo" | "goleiros"; titulo: string; categoria: string | null; fase: string | null;
  minutos: number | null; espaco: string | null; jogadores: number | null; series: number | null; objetivo: string | null; descricao: string | null; regras: string | null;
  favorito: boolean; arquivado: boolean; usos: number };
export async function biblioteca(u: Usuario, f: { arquivados?: boolean } = {}) {
  if (!podeFut(u, "ver")) return [];
  const ids = (await minhasEquipes(u)).map((e) => e.id);
  return query<Exercicio>(
    `SELECT x.id, x.equipe_id, e.nome equipe, x.tipo, x.titulo, x.categoria, x.fase, x.minutos, x.espaco, x.jogadores, x.series, x.objetivo, x.descricao, x.regras, x.favorito, x.arquivado,
            (SELECT COUNT(*) FROM fut_sessao_blocos b WHERE b.exercicio_id = x.id)::int usos
     FROM fut_exercicios x LEFT JOIN fut_equipes e ON e.id = x.equipe_id
     WHERE (x.equipe_id IS NULL OR x.equipe_id = ANY($1::uuid[])) ${f.arquivados ? "" : "AND NOT x.arquivado"}
     ORDER BY x.favorito DESC, x.tipo, x.titulo`, [ids]);
}
