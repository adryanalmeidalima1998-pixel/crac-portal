import "server-only";
import { z } from "zod";
import { one, query, transaction } from "../db";
import type { Usuario } from "../auth";
import { cargaInterna, faixaBemEstar, lerPlanilhaBemEstar, notaBemEstar, type Faixa, type RespostaPlanilha } from "@/lib/fisiologia/regras";
import { notaCrac, type ProntidaoCrac } from "@/lib/fisiologia/formulario-crac";
import { ErroFis, UUID, atletasFis, equipesFis, exigirAtleta, exigirFis, guardarApelido, historicoFis, podeFis, sugerirAtletas } from "./comum";
import { hashDe } from "./gps";
import type { ContextoCard } from "@/lib/fisiologia/cards-bem-estar";

const nota = (max: number) => z.union([z.literal(""), z.null(), z.coerce.number().min(0).max(max)]).optional().transform((v) => (typeof v === "number" ? v : null));
export const BemEstarEntrada = z.object({
  atleta_id: z.coerce.number().int().positive("Escolha o atleta."),
  data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data."),
  momento: z.enum(["pre", "pos"], { message: "Escolha pré ou pós-treino." }),
  sono: nota(10), horas_sono: nota(24), recuperacao: nota(10),
  urina: z.union([z.literal(""), z.null(), z.coerce.number().int().min(1).max(8)]).optional().transform((v) => (typeof v === "number" ? v : null)),
  dor: nota(10),
  dor_local: z.string().trim().max(120).optional().nullable().transform((v) => v || null),
  gastro: z.string().trim().max(200).optional().nullable().transform((v) => v || null),
  peso: z.union([z.literal(""), z.null(), z.coerce.number().min(30).max(200)]).optional().transform((v) => (typeof v === "number" ? v : null)),
  pse: nota(10),
  duracao_min: z.union([z.literal(""), z.null(), z.coerce.number().int().min(1).max(400)]).optional().transform((v) => (typeof v === "number" ? v : null)),
});

const UPSERT = `INSERT INTO fis_bem_estar (atleta_id, data, momento, sono, horas_sono, recuperacao, urina, dor, dor_local, gastro, peso, pse, duracao_min, origem, importacao_id, registrado_por)
  VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
  ON CONFLICT (atleta_id, data, momento) DO UPDATE SET sono = EXCLUDED.sono, horas_sono = EXCLUDED.horas_sono, recuperacao = EXCLUDED.recuperacao,
    urina = EXCLUDED.urina, dor = EXCLUDED.dor, dor_local = EXCLUDED.dor_local, gastro = EXCLUDED.gastro, peso = EXCLUDED.peso, pse = EXCLUDED.pse,
    duracao_min = COALESCE(EXCLUDED.duracao_min, fis_bem_estar.duracao_min), origem = EXCLUDED.origem, importacao_id = EXCLUDED.importacao_id,
    registrado_por = EXCLUDED.registrado_por, registrado_em = now()`;

/** Registro pelo portal (um atleta, um dia, pré ou pós). Registrar de novo o mesmo dia e momento corrige. */
export async function registrarBemEstar(u: Usuario, d: z.infer<typeof BemEstarEntrada>) {
  exigirFis(u, "bem_estar", "Registrar bem-estar: só fisiologia, saúde e administrador.");
  await exigirAtleta(u, d.atleta_id);
  if (d.momento === "pre" && d.sono == null && d.recuperacao == null) throw new ErroFis("Informe ao menos sono e recuperação.");
  if (d.momento === "pos" && d.pse == null) throw new ErroFis("Informe a PSE.");
  await transaction(async (c) => {
    await c.query(UPSERT, [d.atleta_id, d.data, d.momento, d.momento === "pre" ? d.sono : null, d.momento === "pre" ? d.horas_sono : null, d.momento === "pre" ? d.recuperacao : null,
      d.momento === "pre" ? d.urina : null, d.dor, d.dor_local, d.momento === "pre" ? d.gastro : null, d.peso, d.momento === "pos" ? d.pse : null,
      d.momento === "pos" ? d.duracao_min : null, "portal", null, u.id]);
    await historicoFis(c, u, "bem_estar", String(d.atleta_id), "registrar", { data: d.data, momento: d.momento });
  });
}

// ---------------------------------------------------------------- planilha do formulário

export async function previaPlanilha(u: Usuario, arquivoNome: string, texto: string) {
  exigirFis(u, "importar", "Importar a planilha: só fisiologia e administrador.");
  if (texto.length > 5_000_000) throw new ErroFis("Arquivo grande demais (até 5 MB).");
  const p = lerPlanilhaBemEstar(texto);
  if ("erro" in p) throw new ErroFis(p.erro);
  if (!p.respostas.length) throw new ErroFis("Nenhuma resposta com data e atleta na planilha.");
  const hash = hashDe(texto);
  if ((await query("SELECT 1 FROM fis_importacoes WHERE tipo = 'bem_estar' AND arquivo_hash = $1 AND status = 'confirmada'", [hash])).length)
    throw new ErroFis("Esta planilha já foi importada, com o mesmo conteúdo. Nada foi duplicado.");
  return (await one<{ id: string }>("INSERT INTO fis_importacoes (tipo, arquivo_nome, arquivo_hash, conteudo, parametros, criado_por) VALUES ('bem_estar',$1,$2,$3,$4,$5) RETURNING id",
    [arquivoNome.slice(0, 200), hash, texto, JSON.stringify({ momento: p.momento }), u.id]))!.id;
}

export async function obterPreviaPlanilha(u: Usuario, id: string) {
  exigirFis(u, "importar");
  if (!UUID.test(id)) throw new ErroFis("Importação não encontrada.");
  const imp = (await query<{ id: string; status: string; arquivo_nome: string | null; conteudo: string; resultado: object | null }>(
    "SELECT id, status, arquivo_nome, conteudo, resultado FROM fis_importacoes WHERE id = $1 AND tipo = 'bem_estar'", [id]))[0];
  if (!imp) throw new ErroFis("Importação não encontrada.");
  const p = imp.status === "previa" ? lerPlanilhaBemEstar(imp.conteudo) : null;
  const respostas = p && !("erro" in p) ? p.respostas : [];
  const nomes = [...new Set(respostas.map((r) => r.nome))];
  const sug = await sugerirAtletas(nomes);
  const datas = [...new Set(respostas.map((r) => r.data))].sort();
  return {
    imp: { id: imp.id, status: imp.status, arquivo: imp.arquivo_nome, resultado: imp.resultado },
    momento: p && !("erro" in p) ? p.momento : null, ignoradas: p && !("erro" in p) ? p.ignoradas : 0, respostas: respostas.length,
    periodo: datas.length ? `${datas[0]} a ${datas[datas.length - 1]}` : "",
    nomes: nomes.map((n) => ({ nome: n, respostas: respostas.filter((r) => r.nome === n).length, ...sug.get(n)! })),
  };
}

/** Grava as respostas. Atleta + dia + momento é único: reimportar ou repetir a resposta atualiza, não duplica. */
export async function confirmarPlanilha(u: Usuario, id: string, mapa: Record<string, string>) {
  exigirFis(u, "importar");
  const prev = await obterPreviaPlanilha(u, id);
  return transaction(async (c) => {
    const imp = (await c.query<{ status: string; conteudo: string; resultado: { gravadas: number } | null }>("SELECT status, conteudo, resultado FROM fis_importacoes WHERE id = $1 FOR UPDATE", [id])).rows[0];
    if (imp.status === "confirmada") return { gravadas: imp.resultado?.gravadas ?? 0, repetido: true };
    if (imp.status !== "previa") throw new ErroFis("Esta prévia foi descartada.");
    const p = lerPlanilhaBemEstar(imp.conteudo) as { respostas: RespostaPlanilha[] };
    const alvo = new Map<string, number>();
    for (const n of prev.nomes) {
      const v = String(mapa[n.nome] ?? (n.atleta_id ?? ""));
      if (v === "ignorar") continue;
      const aid = Number(v);
      if (!Number.isInteger(aid) || aid <= 0) throw new ErroFis(`Escolha o atleta de "${n.nome}" ou marque para ignorar.`);
      alvo.set(n.nome, aid);
    }
    let gravadas = 0;
    for (const r of p.respostas) {
      const aid = alvo.get(r.nome);
      if (!aid) continue;
      await c.query(UPSERT, [aid, r.data, r.momento, r.sono, r.horas_sono, r.recuperacao, r.urina, r.dor, r.dor_local, r.gastro, r.peso, r.pse, null, "planilha", id, u.id]);
      gravadas++;
    }
    for (const n of prev.nomes) if (alvo.has(n.nome) && n.como !== "nome") await guardarApelido(c, u, n.nome, alvo.get(n.nome)!, "bem_estar");
    await c.query("UPDATE fis_importacoes SET status = 'confirmada', confirmado_em = now(), resultado = $2 WHERE id = $1", [id, JSON.stringify({ gravadas })]);
    await historicoFis(c, u, "bem_estar", id, "importar", { gravadas, ignorados: prev.nomes.filter((n) => !alvo.has(n.nome)).map((n) => n.nome) });
    return { gravadas, repetido: false };
  });
}

// ---------------------------------------------------------------- consulta

export type LinhaDia = {
  atleta_id: number; nome: string; equipe: string | null;
  pre: { hora?: string | null; nota: number | null; faixa: Faixa | null; sono: number | null; horas_sono: number | null; recuperacao: number | null; urina: number | null; dor: number | null; dor_local: string | null; gastro: string | null; peso: number | null; crac: ProntidaoCrac | null } | null;
  pos: { hora?: string | null; pse: number | null; duracao_min: number | null; carga: number | null; dor: number | null; dor_local: string | null; peso: number | null } | null;
};
const cargaDoRegistro = (r: { pse: number | null; origem: string }, duracao: number | null) =>
  r.origem === "google"
    ? (r.pse !== null && duracao !== null ? Number((r.pse * duracao).toFixed(2)) : null)
    : cargaInterna(r.pse, duracao);
/**
 * Respostas do dia por atleta. "bem_estar_ver" permite consultar as respostas esportivas do questionário
 * no próprio escopo, inclusive os cinco domínios, dor localizada e hidratação. "bem_estar" permanece
 * exclusivo para registro e sintomas clínicos legados. A duração vem do registro ou, sem ela, do GPS do dia.
 */
export async function bemEstarDoDia(u: Usuario, data: string, equipe?: string | null): Promise<LinhaDia[]> {
  exigirFis(u, "fisiologia");
  const detalhe = podeFis(u, "bem_estar_ver");
  const v = await atletasFis(u);
  const p: unknown[] = [data];
  let w = "";
  if (v) { p.push(v); w += ` AND b.atleta_id = ANY($${p.length}::int[])`; }
  if (equipe && UUID.test(equipe)) { p.push(equipe); w += ` AND vv.equipe_id = $${p.length}`; }
  const rows = await query<{ atleta_id: number; nome: string; equipe: string | null; momento: "pre" | "pos"; sono: number | null; horas_sono: number | null; recuperacao: number | null; urina: number | null;
    dor: number | null; dor_local: string | null; gastro: string | null; peso: number | null; pse: number | null; duracao_min: number | null; gps_min: number | null; prontidao: ProntidaoCrac | null; origem: string; hora: string | null }>(
    `SELECT b.atleta_id, a.nome, e.nome equipe, b.momento, b.sono::float sono, b.horas_sono::float horas_sono, b.recuperacao::float recuperacao, b.urina, b.dor::float dor,
            b.dor_local, b.gastro, b.peso::float peso, b.pse::float pse, b.duracao_min::float duracao_min, b.prontidao, b.origem,
            to_char(gf.respondido_em, 'HH24:MI:SS') hora,
            (SELECT max(g.duracao_min)::float FROM fis_gps g JOIN fis_sessoes s ON s.id = g.sessao_id WHERE g.atleta_id = b.atleta_id AND s.data = b.data AND g.bloco = '') gps_min
     FROM fis_bem_estar_consulta b JOIN squad a ON a.id = b.atleta_id
     LEFT JOIN fis_bem_estar_crac gf ON b.origem='google' AND (gf.atleta_id,gf.data,gf.momento)=(b.atleta_id,b.data,b.momento)
     LEFT JOIN fut_vinculos vv ON vv.atleta_id = a.id AND vv.fim IS NULL LEFT JOIN fut_equipes e ON e.id = vv.equipe_id
     WHERE b.data = $1 ${w} ORDER BY a.nome`, p);
  const por = new Map<number, LinhaDia>();
  for (const r of rows) {
    const l = por.get(r.atleta_id) ?? { atleta_id: r.atleta_id, nome: r.nome, equipe: r.equipe, pre: null, pos: null };
    if (r.momento === "pre") {
      const n = r.prontidao ? notaCrac(r.prontidao) : notaBemEstar(r);
      const faixa = n === null ? null : faixaBemEstar(n, r.recuperacao);
      l.pre = detalhe
        ? { hora: r.hora, nota: n, faixa, sono: r.sono, horas_sono: r.horas_sono, recuperacao: r.recuperacao, urina: r.urina, dor: r.dor, dor_local: r.dor_local, gastro: podeFis(u, "bem_estar") ? r.gastro : null, peso: r.peso, crac: r.prontidao }
        : { nota: n, faixa, sono: null, horas_sono: null, recuperacao: null, urina: null, dor: null, dor_local: null, gastro: null, peso: null, crac: null };
    } else {
      const dur = r.origem === "google" ? r.duracao_min : r.duracao_min ?? r.gps_min;
      l.pos = { hora: detalhe ? r.hora : null, pse: r.pse, duracao_min: dur, carga: cargaDoRegistro(r, dur), dor: detalhe ? r.dor : null, dor_local: detalhe ? r.dor_local : null, peso: detalhe ? r.peso : null };
    }
    por.set(r.atleta_id, l);
  }
  const ordem: Record<Faixa, number> = { critico: 0, atencao: 1, apto: 2 };
  return [...por.values()].sort((a, b) => (ordem[a.pre?.faixa ?? "apto"] - ordem[b.pre?.faixa ?? "apto"]) || a.nome.localeCompare(b.nome, "pt-BR"));
}

/** Identidade pelo ID único e número de sessões de GPS do dia anterior, dentro do escopo da consulta. */
export async function contextoCardsBemEstar(u: Usuario, dia: string, ids: number[], equipe?: string | null): Promise<ContextoCard[]> {
  exigirFis(u, "fisiologia");
  const [escopo, equipes] = await Promise.all([atletasFis(u), equipesFis(u)]);
  const alvo = [...new Set(ids)].filter(id => escopo === null || escopo.includes(id));
  if (!alvo.length) return [];
  const eqs = equipes.map(e => e.id).filter(id => !equipe || equipe === id);
  return query<ContextoCard>(
    `SELECT a.id atleta_id, a.posicao, a.foto_id IS NOT NULL tem_foto,
      (SELECT count(DISTINCT g.sessao_id)::int FROM fis_gps g JOIN fis_sessoes s ON s.id=g.sessao_id
       WHERE g.atleta_id=a.id AND g.bloco='' AND s.data=$2::date-1 AND s.equipe_id=ANY($3::uuid[])) gps_sessoes
     FROM squad a WHERE a.id=ANY($1::int[])`, [alvo, dia, eqs]);
}

/** Série do atleta (últimos dias): nota, faixa, PSE e carga; detalhe só para quem tem "bem_estar_ver". */
export async function bemEstarDoAtleta(u: Usuario, atletaId: number, dias = 28) {
  exigirFis(u, "fisiologia");
  await exigirAtleta(u, atletaId);
  const detalhe = podeFis(u, "bem_estar_ver");
  const rows = await query<{ data: string; momento: string; sono: number | null; horas_sono: number | null; recuperacao: number | null; urina: number | null; dor: number | null; dor_local: string | null; pse: number | null; duracao_min: number | null; prontidao: ProntidaoCrac | null; origem: string; hora: string | null }>(
    `SELECT data::text data, momento, sono::float sono, horas_sono::float horas_sono, recuperacao::float recuperacao, urina, dor::float dor, dor_local, pse::float pse, duracao_min::float duracao_min, prontidao, origem,
            (SELECT to_char(g.respondido_em, 'HH24:MI:SS') FROM fis_bem_estar_crac g
             WHERE b.origem='google' AND (g.atleta_id,g.data,g.momento)=(b.atleta_id,b.data,b.momento)) hora
     FROM fis_bem_estar_consulta b WHERE atleta_id = $1 AND data > (now() AT TIME ZONE 'America/Sao_Paulo')::date - $2::int ORDER BY data DESC`, [atletaId, dias]);
  const datas = [...new Set(rows.map((r) => r.data))];
  return datas.map((d) => {
    const pre = rows.find((r) => r.data === d && r.momento === "pre");
    const pos = rows.find((r) => r.data === d && r.momento === "pos");
    const n = pre?.prontidao ? notaCrac(pre.prontidao) : pre ? notaBemEstar(pre) : null;
    return {
      horaPre: detalhe ? pre?.hora : null, horaPos: detalhe ? pos?.hora : null,
      data: d, nota: n, faixa: n != null ? faixaBemEstar(n, pre?.recuperacao) : null,
      pse: pos?.pse ?? null, minutos: pos?.duracao_min ?? null, carga: pos ? cargaDoRegistro(pos, pos.duracao_min) : null,
      crac: detalhe ? pre?.prontidao ?? null : null,
      dor: detalhe ? (pre?.dor ?? pos?.dor ?? null) : null, dor_local: detalhe ? (pre?.dor_local ?? pos?.dor_local ?? null) : null, sono: detalhe ? pre?.sono ?? null : null,
    };
  });
}
