import "server-only";
import type { PoolClient } from "pg";
import { createHash, randomUUID } from "node:crypto";
import { transaction } from "../db";
import type { Usuario } from "../auth";
import { permite } from "@/lib/permissoes";
import { normName } from "@/lib/fisiologia/nomes";
import { hojeBR } from "@/lib/periodo";
import {
  loteSchema,
  limite,
  type Prato,
  type Semana,
} from "@/lib/nutricao/semana";
export const individual = (u: Usuario) =>
  permite(u.perfil, "nut.nutricao", "individual");
export const producao = (u: Usuario) =>
  permite(u.perfil, "nut.nutricao", "producao");
export const clinico = (u: Usuario) =>
  permite(u.perfil, "sau.saude", "clinico");
const sha = (s: string | Buffer) =>
  createHash("sha256").update(s).digest("hex");
export class Restricao extends Error {}
function validar(pdf: string, hash?: string) {
  const b = Buffer.from(pdf, "base64"),
    s = b.toString("latin1");
  if (
    !s.startsWith("%PDF-") ||
    !s.trimEnd().endsWith("%%EOF") ||
    /\/(JavaScript|JS|Launch|EmbeddedFile|OpenAction|RichMedia|XFA|Encrypt)\b/i.test(
      s,
    ) ||
    (hash && sha(b) !== hash)
  )
    throw new Restricao("Revise o PDF ou a assinatura do documento.");
}
export async function equipe(c: PoolClient, u: Usuario) {
  if (u.trocar_senha || (!individual(u) && !producao(u)))
    throw new Restricao("Acesso restrito.");
  const r = await c.query<{ id: string }>(
    `SELECT q.id FROM fut_equipes q JOIN entidades e ON e.id=q.entidade_id AND e.ativa AND e.nome_curto='CRAC'
 JOIN usuarios u ON u.id=$1 AND u.ativo AND NOT u.trocar_senha AND u.perfil=$2
 WHERE q.ativa AND q.tipo='profissional' AND q.codigo='PRO' AND
 (u.perfil='admin' OR EXISTS(SELECT 1 FROM usuario_entidades x WHERE x.usuario_id=u.id AND x.entidade_id=e.id))`,
    [u.id, u.perfil],
  );
  if (r.rows.length !== 1) throw new Restricao("Sem acesso ao profissional.");
  return r.rows[0].id;
}
// Os documentos ficam separados dos eventos operacionais e da auditoria geral.
async function privado(
  c: PoolClient,
  u: Usuario,
  tipo: string,
  id: string,
  d: object,
) {
  await c.query(
    "INSERT INTO fis_historico(alvo_tipo,alvo_id,acao,detalhes,usuario_id) VALUES($1,$2,'receber',$3,$4)",
    [tipo, id, JSON.stringify(d), u.id],
  );
}
async function evento(
  c: PoolClient,
  u: Usuario,
  id: string,
  acao: string,
  d: object,
) {
  await c.query(
    "INSERT INTO nut_historico(alvo_tipo,alvo_id,acao,detalhes,usuario_id) VALUES('cardapio',$1,$2,$3,$4)",
    [id, acao, JSON.stringify(d), u.id],
  );
}
export async function importar(u: Usuario, raw: string, confirmar = false) {
  if (u.perfil !== "admin" || Buffer.byteLength(raw) > limite)
    throw new Restricao("Importação restrita ou arquivo muito grande.");
  const l = loteSchema.parse(JSON.parse(raw)),
    digest = sha(raw);
  if (l.recebido > hojeBR().iso) throw new Restricao("Recebimento futuro.");
  validar(l.semana.pdf, l.semana.hash);
  if (l.fisio) validar(l.fisio.pdf);
  for (const a of l.atletas) if (a.plano) validar(a.plano.pdf, a.plano.hash);
  return transaction(async (c) => {
    const q = await equipe(c, u);
    await c.query("SELECT pg_advisory_xact_lock(hashtext($1))", ["menu:" + q]);
    const prev = (
      await c.query(
        "SELECT detalhes->>'digest' hash, detalhes->>'recebido' dia FROM nut_historico WHERE alvo_id=$1 AND acao='semana_pro' ORDER BY id DESC LIMIT 1",
        [q],
      )
    ).rows[0];
    if (prev?.hash === digest)
      throw new Restricao("Lote já registrado. Nenhuma duplicação.");
    if (prev && prev.dia >= l.recebido)
      throw new Restricao(
        "Já existe uma semana de referência nessa data ou mais recente.",
      );
    const elenco = (
      await c.query<{ id: number; nome: string }>(
        `SELECT s.id,s.nome FROM squad s JOIN fut_vinculos v ON v.atleta_id=s.id WHERE v.equipe_id=$1 AND v.fim IS NULL AND coalesce(s.ativo,true) ORDER BY s.id FOR UPDATE OF s,v`,
        [q],
      )
    ).rows;
    const invalidos = l.atletas.filter(
      (a) =>
        !elenco.some(
          (s) => a.id === s.id && normName(a.nome) === normName(s.nome),
        ),
    );
    if (invalidos.length)
      throw new Restricao(
        "Conferir vínculo e nome no elenco para " +
          invalidos.map((a) => "#" + a.id).join(", ") +
          ".",
      );
    if (confirmar)
      await c.query(
        "LOCK TABLE nut_planos, nut_avaliacoes IN SHARE ROW EXCLUSIVE MODE",
      );
    const conflitos = await c.query(
      `SELECT atleta_id FROM nut_planos WHERE atleta_id=ANY($1::int[]) AND status='ativo'
 UNION SELECT atleta_id FROM nut_avaliacoes WHERE atleta_id=ANY($2::int[]) AND data=$3`,
      [
        l.atletas.filter((a) => a.plano).map((a) => a.id),
        l.atletas.filter((a) => a.avaliacao).map((a) => a.id),
        l.composicao.data,
      ],
    );
    if (conflitos.rowCount)
      throw new Restricao(
        "Já há plano ativo ou avaliação nessa data para " +
          conflitos.rows.map((r) => "#" + r.atleta_id).join(", ") +
          ". Nada substituído.",
      );
    const resumo = {
      digest,
      recebido: l.recebido,
      data: l.composicao.data,
      fisio: l.fisio?.data,
      nomes: l.atletas.map((a) => a.nome),
      consultas: l.atletas.filter((a) => a.consulta).map((a) => a.nome),
      planos: l.atletas.filter((a) => a.plano).map((a) => a.nome),
      avaliacoes: l.atletas.filter((a) => a.avaliacao).length,
      anamneses: l.atletas.filter((a) => a.anamnese).length,
    };
    if (!confirmar) return resumo;
    const { pdf, hash, original, ...grade } = l.semana;
    await evento(c, u, q, "semana_pro", {
      ...grade,
      digest,
      recebido: l.recebido,
      temporada: l.temporada,
    });
    await privado(c, u, "menu_pdf", q, { pdf, hash, original });
    if (l.fisio) await privado(c, u, "pro_fisio", q, l.fisio);
    for (const a of l.atletas) {
      const ref = q + ":" + a.id;
      if (a.anamnese)
        await privado(c, u, "pro_anamnese", ref, {
          dados: a.anamnese,
          recebido: l.recebido,
          hash: l.anamnese,
        });
      if (a.consulta)
        await privado(c, u, "pro_consulta", ref, { recebido: l.recebido });
      if (a.avaliacao) {
        const v = a.avaliacao;
        await c.query(
          `INSERT INTO nut_avaliacoes(atleta_id,data,peso_kg,estatura_cm,gordura_pct,massa_magra_kg,massa_muscular_kg,observacao,chave_envio,criado_por)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
          [
            a.id,
            l.composicao.data,
            v.peso,
            v.altura,
            v.gordura,
            v.magra,
            v.muscular,
            "Data de referência da planilha de composição corporal. Recebida em " +
              l.recebido +
              ".",
            randomUUID(),
            u.id,
          ],
        );
        await privado(c, u, "pro_composicao", ref, l.composicao);
      }
      if (a.plano) {
        const p = a.plano;
        const id = (
          await c.query(
            `INSERT INTO nut_planos(atleta_id,inicio,objetivo,orientacoes,chave_envio,criado_por)
 VALUES($1,$2,$3,$4,$5,$6) RETURNING id`,
            [
              a.id,
              l.recebido,
              p.objetivo,
              "Início operacional pelo recebimento. Consulte o PDF na ficha. Suplementação sujeita à avaliação individual.",
              randomUUID(),
              u.id,
            ],
          )
        ).rows[0].id;
        await privado(c, u, "pro_plano", id, {
          pdf: p.pdf,
          hash: p.hash,
          original: p.original,
        });
        await evento(c, u, id, "porcoes_pro", { refeicoes: p.refeicoes });
      }
    }
    await c.query(
      "INSERT INTO auditoria(usuario_id,acao,alvo,detalhes) VALUES($1,'nutricao.semana.receber',$2,$3)",
      [u.id, q, JSON.stringify({ digest, total: l.atletas.length })],
    );
    return resumo;
  });
}
const vinculo = `FROM squad s JOIN fut_vinculos v ON v.atleta_id=s.id AND v.equipe_id=$1 AND v.fim IS NULL
 LEFT JOIN nut_planos p ON p.atleta_id=s.id AND p.status='ativo' AND p.inicio<=(now() AT TIME ZONE 'America/Sao_Paulo')::date AND (p.fim IS NULL OR p.fim>=(now() AT TIME ZONE 'America/Sao_Paulo')::date)
 LEFT JOIN nut_historico h ON h.alvo_id=p.id::text AND h.acao='porcoes_pro' WHERE coalesce(s.ativo,true)`;
export async function painel(u: Usuario, id?: number) {
  return transaction(async (c) => {
    const q = await equipe(c, u);
    const semana = (
      await c.query<{ d: Semana }>(
        "SELECT detalhes-'digest' d FROM nut_historico WHERE alvo_id=$1 AND acao='semana_pro' ORDER BY id DESC LIMIT 1",
        [q],
      )
    ).rows[0]?.d;
    const linhas = (
      await c.query<{
        id: number;
        nome: string;
        plano: string | null;
        pratos: Prato[] | null;
      }>(
        `SELECT s.id,s.nome,p.id plano,h.detalhes->'refeicoes' pratos ${vinculo} AND ($2::int IS NULL OR s.id=$2) ORDER BY s.nome`,
        [q, id ?? null],
      )
    ).rows;
    const consultas = individual(u)
      ? (
          await c.query<{ id: number; dia: string }>(
            `SELECT DISTINCT ON (s.id) s.id,f.detalhes->>'recebido' dia FROM squad s
 JOIN fis_historico f ON f.alvo_tipo='pro_consulta' AND f.alvo_id=$1||':'||s.id::text WHERE s.id=ANY($2::int[]) ORDER BY s.id,f.id DESC`,
            [q, linhas.map((a) => a.id)],
          )
        ).rows
      : [];
    const anamnese =
      id && clinico(u) && linhas.length
        ? (
            await c.query<{ dados: string[]; dia: string }>(
              "SELECT detalhes->'dados' dados,detalhes->>'recebido' dia FROM fis_historico WHERE alvo_tipo='pro_anamnese' AND alvo_id=$1 ORDER BY id DESC LIMIT 1",
              [q + ":" + id],
            )
          ).rows[0]
        : null;
    const fisio = clinico(u)
      ? (
          await c.query(
            "SELECT detalhes->>'data' dia FROM fis_historico WHERE alvo_tipo='pro_fisio' AND alvo_id=$1 ORDER BY id DESC LIMIT 1",
            [q],
          )
        ).rows[0]?.dia
      : null;
    const dia = hojeBR().iso;
    const servidos = (
      await c.query<{ chave: string; feito: boolean }>(
        `SELECT DISTINCT ON (alvo_id) alvo_id chave,acao='servir_pro' feito FROM nut_historico WHERE alvo_id=ANY($1::text[]) AND acao IN ('servir_pro','reabrir_pro') ORDER BY alvo_id,id DESC`,
        [
          linhas
            .filter((a) => a.pratos)
            .flatMap((a) =>
              a.pratos!.map((_, i) => a.plano + ":" + dia + ":" + i),
            ),
        ],
      )
    ).rows
      .filter((x) => x.feito)
      .map((x) => x.chave);
    return { semana, linhas, consultas, anamnese, fisio, dia, servidos };
  });
}
export async function servir(u: Usuario, chave: string, feito: boolean) {
  if (!producao(u)) throw new Restricao("Sem permissão para servir.");
  return transaction(async (c) => {
    const q = await equipe(c, u);
    const [plano, dia, i, ...resto] = chave.split(":");
    if (
      resto.length ||
      !/^\d$/.test(i) ||
      +i > 4 ||
      dia !== hojeBR().iso ||
      !(
        await c.query(
          `SELECT s.id ${vinculo} AND p.id=$2 AND h.id IS NOT NULL FOR UPDATE OF s,v`,
          [q, plano],
        )
      ).rowCount
    )
      throw new Restricao("Reveja o plano ou o dia.");
    const atual = (
      await c.query(
        "SELECT acao FROM nut_historico WHERE alvo_id=$1 ORDER BY id DESC LIMIT 1",
        [chave],
      )
    ).rows[0];
    if ((atual?.acao === "servir_pro") !== feito)
      await evento(c, u, chave, feito ? "servir_pro" : "reabrir_pro", {});
  });
}
export async function documento(u: Usuario, tipo: string, id?: number) {
  return transaction(async (c) => {
    const q = await equipe(c, u);
    let ref = q;
    if (tipo === "pro_plano" && individual(u) && id) {
      ref = (await c.query(`SELECT p.id ${vinculo} AND s.id=$2`, [q, id]))
        .rows[0]?.id;
    } else if (tipo !== "menu_pdf" && !(tipo === "pro_fisio" && clinico(u)))
      return null;
    if (!ref) return null;
    return (
      await c.query(
        "SELECT detalhes->>'pdf' pdf FROM fis_historico WHERE alvo_tipo=$1 AND alvo_id=$2 ORDER BY id DESC LIMIT 1",
        [tipo, ref],
      )
    ).rows[0]?.pdf as string | undefined;
  });
}
