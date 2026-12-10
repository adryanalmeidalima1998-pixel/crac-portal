import "server-only";
import { z } from "zod";
import { query, transaction } from "../db";
import type { Usuario } from "../auth";
import { avaliar } from "@/lib/fisiologia/maturacao";
import { ErroFis, UUID, atletasFis, exigirAtleta, exigirFis, historicoFis } from "./comum";

const medida = (min: number, max: number, msg: string) => z.coerce.number({ message: msg }).min(min, msg).max(max, msg);
export const MaturacaoEntrada = z.object({
  atleta_id: z.coerce.number().int().positive("Escolha o atleta."),
  data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data da avaliação."),
  sexo: z.enum(["Masculino", "Feminino"]),
  estatura: medida(100, 230, "Estatura entre 100 e 230 cm."),
  peso: medida(20, 150, "Massa corporal entre 20 e 150 kg."),
  banco: medida(0, 80, "Altura do banco entre 0 e 80 cm."),
  sentado_chao: medida(60, 200, "Altura sentado (do chão até a cabeça) entre 60 e 200 cm."),
  observacoes: z.string().trim().max(1000).optional().nullable().transform((v) => v || null),
  responsavel: z.string().trim().max(120).optional().nullable().transform((v) => v || null),
  chave_envio: z.string().uuid(),
});

export async function salvarMaturacao(u: Usuario, d: z.infer<typeof MaturacaoEntrada>) {
  exigirFis(u, "maturacao", "Avaliar maturação: só fisiologia, saúde e administrador.");
  const a = await exigirAtleta(u, d.atleta_id);
  if (!a.data_nascimento) throw new ErroFis("Cadastre a data de nascimento do atleta no Elenco antes de avaliar.");
  const r = avaliar({ sexo: d.sexo, nascimento: a.data_nascimento, data: d.data, estatura: d.estatura, peso: d.peso, banco: d.banco, sentadoChao: d.sentado_chao });
  if ("erro" in r) throw new ErroFis(r.erro ?? "Medidas inválidas.");
  if (r.alturaSentado <= 0 || r.comprimentoPernas <= 0) throw new ErroFis("Confira a altura sentado e a altura do banco.");
  return transaction(async (c) => {
    const ja = (await c.query<{ id: string }>("SELECT id FROM fis_maturacao WHERE chave_envio = $1", [d.chave_envio])).rows[0];
    if (ja) return ja.id;
    const id = (await c.query<{ id: string }>(
      `INSERT INTO fis_maturacao (atleta_id, data, sexo, estatura, peso, banco, sentado_chao, altura_sentado, comprimento_pernas, idade_decimal, offset_pvc, idade_pvc,
         estado, timing, observacoes, responsavel, chave_envio, criado_por) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18) RETURNING id`,
      [d.atleta_id, d.data, d.sexo, d.estatura, d.peso, d.banco, d.sentado_chao, r.alturaSentado, r.comprimentoPernas, r.idade, r.dpvc, r.idadePVC, r.estado, r.timing,
        d.observacoes, d.responsavel ?? u.nome, d.chave_envio, u.id])).rows[0].id;
    await historicoFis(c, u, "maturacao", id, "avaliar", { atleta: d.atleta_id, data: d.data, offset: r.dpvc });
    return id;
  });
}

export type Avaliacao = {
  id: string; atleta_id: number; nome: string; equipe: string | null; data: string; sexo: "Masculino" | "Feminino"; estatura: number; peso: number; banco: number; sentado_chao: number;
  altura_sentado: number; comprimento_pernas: number; idade_decimal: number; offset_pvc: number; idade_pvc: number; estado: string; timing: string;
  observacoes: string | null; responsavel: string | null; data_nascimento: string | null;
};
const COLS = `m.id, m.atleta_id, a.nome, e.nome equipe, m.data::text data, m.sexo, m.estatura::float estatura, m.peso::float peso, m.banco::float banco, m.sentado_chao::float sentado_chao,
  m.altura_sentado::float altura_sentado, m.comprimento_pernas::float comprimento_pernas, m.idade_decimal::float idade_decimal, m.offset_pvc::float offset_pvc,
  m.idade_pvc::float idade_pvc, m.estado, m.timing, m.observacoes, m.responsavel, a.data_nascimento::text data_nascimento`;
const FROM = `FROM fis_maturacao m JOIN squad a ON a.id = m.atleta_id LEFT JOIN fut_vinculos v ON v.atleta_id = a.id AND v.fim IS NULL LEFT JOIN fut_equipes e ON e.id = v.equipe_id`;

/** Última avaliação de cada atleta visível. */
export async function ultimasAvaliacoes(u: Usuario) {
  exigirFis(u, "fisiologia");
  const v = await atletasFis(u);
  return query<Avaliacao>(`SELECT DISTINCT ON (m.atleta_id) ${COLS} ${FROM} ${v ? "WHERE m.atleta_id = ANY($1::int[])" : ""} ORDER BY m.atleta_id, m.data DESC, m.criado_em DESC`, v ? [v] : []);
}
export async function avaliacoesDoAtleta(u: Usuario, atletaId: number) {
  exigirFis(u, "fisiologia");
  await exigirAtleta(u, atletaId);
  return query<Avaliacao>(`SELECT ${COLS} ${FROM} WHERE m.atleta_id = $1 ORDER BY m.data DESC, m.criado_em DESC`, [atletaId]);
}
export async function obterAvaliacao(u: Usuario, id: string) {
  exigirFis(u, "fisiologia");
  if (!UUID.test(id)) throw new ErroFis("Avaliação não encontrada.");
  const a = (await query<Avaliacao>(`SELECT ${COLS} ${FROM} WHERE m.id = $1`, [id]))[0];
  if (!a) throw new ErroFis("Avaliação não encontrada.");
  await exigirAtleta(u, a.atleta_id);
  return a;
}
