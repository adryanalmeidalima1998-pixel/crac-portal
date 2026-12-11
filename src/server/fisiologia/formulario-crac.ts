import "server-only";
import { cache } from "react";
import { normName } from "@/lib/fisiologia/nomes";
import { lerFormularioCrac } from "@/lib/fisiologia/formulario-crac";
import { query, transaction } from "../db";
import type { Usuario } from "../auth";
import { exigirFis, podeFis } from "./comum";

type Estado = {
  sincronizado_em: string | null; erro: boolean; respostas: number;
  invalidas: number; incompletas: number; sem_vinculo: string[];
};

const ESTADO = `SELECT to_char(sincronizado_em AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI') sincronizado_em,
  erro, respostas, invalidas, incompletas, sem_vinculo FROM fis_bem_estar_crac_sincronia WHERE id`;
const LIMITE_BYTES = 5_000_000;

function origemCrac() {
  const valor = process.env.CRAC_BEM_ESTAR_TSV;
  if (!valor) return null;
  const url = new URL(valor);
  if (url.origin !== "https://docs.google.com" || !/^\/spreadsheets\/d\/e\/[\w-]+\/pub$/.test(url.pathname) ||
      url.searchParams.get("output") !== "tsv" || url.username || url.password) {
    throw new Error("Origem da planilha de bem-estar inválida.");
  }
  return url;
}

async function baixarTsv(url: URL) {
  const r = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(6500) });
  if (!r.ok || !r.body || Number(r.headers.get("content-length")) > LIMITE_BYTES) throw new Error("Falha ao ler a origem.");
  const leitor = r.body.getReader();
  const dec = new TextDecoder();
  let bytes = 0;
  let texto = "";
  try {
    for (;;) {
      const { done, value } = await leitor.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > LIMITE_BYTES) throw new Error("Planilha acima do tamanho permitido.");
      texto += dec.decode(value, { stream: true });
    }
    return texto + dec.decode();
  } finally {
    await leitor.cancel().catch(() => {});
  }
}

const sincronizar = cache(async (manual: boolean) => {
  const url = origemCrac();
  if (!url) return null;
  await transaction(async (c) => {
    // Um único leitor por vez. A visita seguinte ao painel repete a consulta após dois minutos.
    const trava = await c.query(
      `SELECT id FROM fis_bem_estar_crac_sincronia
       WHERE id AND (tentativa_em IS NULL OR tentativa_em <= now() - make_interval(secs => $1))
       FOR UPDATE SKIP LOCKED`, [manual ? 5 : 120],
    );
    if (!trava.rowCount) return;
    let planilha: ReturnType<typeof lerFormularioCrac>;
    try {
      planilha = lerFormularioCrac(await baixarTsv(url));
    } catch {
      await c.query("UPDATE fis_bem_estar_crac_sincronia SET tentativa_em=now(), erro=true WHERE id");
      return;
    }
    const elenco = (await c.query<{ id: number; nome: string }>(
      `SELECT s.id, s.nome FROM squad s JOIN fut_vinculos v ON v.atleta_id = s.id
       JOIN fut_equipes e ON e.id = v.equipe_id
       WHERE s.ativo AND v.fim IS NULL AND e.ativa AND e.codigo = 'PRO'`,
    )).rows;
    const porNome = new Map<string, number | null>();
    for (const a of elenco) {
      const nome = normName(a.nome);
      porNome.set(nome, porNome.has(nome) ? null : a.id);
    }

    const pendentes = new Set<string>();
    const porDia = new Map<string, {
      atleta_id: number; data: string; momento: string; respondido_em: string;
      prontidao: (typeof planilha.respostas)[number]["prontidao"]; pse: number | null; duracao_min: number | null;
    }>();
    for (const r of planilha.respostas) {
      const atleta_id = porNome.get(normName(r.nome));
      if (!atleta_id) { pendentes.add(r.nome.slice(0, 180)); continue; }
      const chave = `${atleta_id}:${r.data}:${r.momento}`;
      if ((porDia.get(chave)?.respondido_em ?? "") > r.respondidoEm) continue;
      porDia.set(chave, {
        atleta_id, data: r.data, momento: r.momento, respondido_em: r.respondidoEm,
        prontidao: r.prontidao, pse: r.pse, duracao_min: r.minutos,
      });
    }
    if (porDia.size) {
      await c.query(
        `INSERT INTO fis_bem_estar_crac AS g (atleta_id, data, momento, respondido_em, prontidao, pse, duracao_min)
         SELECT atleta_id, data, momento, respondido_em, prontidao, pse, duracao_min
         FROM jsonb_to_recordset($1::jsonb) AS x(atleta_id int, data date, momento text, respondido_em timestamp, prontidao jsonb, pse smallint, duracao_min numeric)
         ON CONFLICT (atleta_id, data, momento) DO UPDATE
         SET respondido_em=EXCLUDED.respondido_em, prontidao=EXCLUDED.prontidao, pse=EXCLUDED.pse, duracao_min=EXCLUDED.duracao_min
         WHERE g.respondido_em <= EXCLUDED.respondido_em
           AND (g.respondido_em, g.prontidao, g.pse, g.duracao_min)
                 IS DISTINCT FROM (EXCLUDED.respondido_em, EXCLUDED.prontidao, EXCLUDED.pse, EXCLUDED.duracao_min)`,
        [JSON.stringify([...porDia.values()])],
      );
    }
    await c.query(
      `UPDATE fis_bem_estar_crac_sincronia
       SET tentativa_em=now(), sincronizado_em=now(), erro=false, respostas=$1, invalidas=$2, incompletas=$3, sem_vinculo=$4 WHERE id`,
      [planilha.respostas.length, planilha.invalidas, planilha.incompletas, [...pendentes].sort((a, b) => a.localeCompare(b, "pt-BR"))],
    );
  });
  return (await query<Estado>(ESTADO))[0];
});

export async function atualizarFormularioCrac(u: Usuario, manual = false) {
  exigirFis(u, manual ? "importar" : "fisiologia");
  const estado = await sincronizar(manual);
  if (!estado) return null;
  // Nomes pendentes e estado detalhado da importação são para quem administra a fonte.
  if (!podeFis(u, "bem_estar")) return null;
  return estado;
}
