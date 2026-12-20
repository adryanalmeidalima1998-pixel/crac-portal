import { z } from "zod";
import { acesso, evento, exigir, hoje, sha, type U } from "./base";
import { agenda } from "./jogo";
import { transaction } from "../db";
import { podeFis } from "../fisiologia/comum";
export const fim = "2027-03-31";
export const piloto = "Operação esportiva · piloto";
const cab = {
  entidade: z.uuid(),
  jogo: z.uuid(),
  data: z.iso.date(),
  externo: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
  revisao: z.number().int().min(1).max(99999),
};
export const pacotePiloto = z.discriminatedUnion("tipo", [
  z.strictObject({
    ...cab,
    tipo: z.literal("escalacao"),
    lista: z
      .array(
        z.strictObject({
          atleta: z.number().int().positive().max(2147483647),
          camisa: z.number().int().min(1).max(999),
          papel: z.enum(["titular", "reserva"]),
        }),
      )
      .min(11)
      .max(40),
  }),
  z.strictObject({
    ...cab,
    tipo: z.literal("imprensa"),
    formato: z.enum(["pdf", "html"]),
    paginas: z.number().int().min(1).max(100),
  }),
  z.strictObject({
    ...cab,
    tipo: z.literal("fisiologia"),
    sessoes: z.number().int().min(1).max(30),
    participantes: z.number().int().min(1).max(100),
  }),
]);
export function validarPiloto(d: z.infer<typeof pacotePiloto>, dia: string) {
  exigir(
    dia <= fim && d.data <= fim,
    "Prazo do piloto encerrado ou partida posterior a março de 2027.",
  );
  if (d.tipo === "escalacao")
    exigir(
      d.lista.filter((a) => a.papel === "titular").length === 11 &&
        new Set(d.lista.map((a) => a.camisa)).size === d.lista.length &&
        new Set(d.lista.map((a) => a.atleta)).size === d.lista.length,
      "Confira os onze titulares, camisas e atletas repetidos.",
    );
}
export async function ensaiar(u: U, entrada: unknown, confirmar?: string) {
  const d = pacotePiloto.parse(entrada);
  const e = d.entidade;
  await acesso(
    u,
    e,
    d.tipo === "fisiologia"
      ? ["fisiologia", "saude", "admin"]
      : ["executivo", "admin"],
  );
  if (d.tipo === "fisiologia")
    exigir(podeFis(u, "importar"), "Perfil sem permissão de importação.");
  validarPiloto(d, hoje());
  return transaction(async (c) => {
    const ok = await c.query(
      "SELECT id FROM gov_processos WHERE entidade=$1 AND tipo='integracao' AND estado='apto para teste' AND dados->>'canal'=$2 FOR SHARE",
      [e, piloto],
    );
    exigir(
      ok.rowCount,
      "Registre a autorização do piloto no catálogo de integrações.",
    );
    const j = await agenda(c, d.jogo, e);
    exigir(j.dia === d.data, "Data diferente da agenda do clube.");
    if (d.tipo === "escalacao") {
      const ids = d.lista.map((l) => l.atleta);
      const r = await c.query(
        "SELECT DISTINCT s.id FROM squad s JOIN fut_vinculos v ON v.atleta_id=s.id WHERE s.ativo AND v.equipe_id=$1 AND s.id=ANY($2::int[]) AND v.inicio<=$3 AND (v.fim IS NULL OR v.fim>=$3)",
        [j.equipe_id, ids, j.dia],
      );
      exigir(
        r.rowCount === ids.length,
        "Confira os vínculos da equipe na data.",
      );
    }
    const hash = sha(JSON.stringify(d)),
      canal = "piloto-" + d.tipo;
    const resumo = {
      jogo: d.jogo,
      data: d.data,
      origem: sha(d.externo),
      quantidade:
        d.tipo === "escalacao"
          ? d.lista.length
          : d.tipo === "imprensa"
            ? d.paginas
            : d.participantes,
    };
    const previa = {
      hash,
      partida: j.adversario,
      dia: j.dia,
      tipo: d.tipo,
      quantidade: resumo.quantidade,
    };
    if (!confirmar) return previa;
    exigir(hash === confirmar, "O arquivo foi alterado. Confira a prévia.");
    await c
      .query("SELECT id FROM entidades WHERE id=$1 AND ativa FOR UPDATE", [e])
      .then((r) => exigir(r.rowCount, "Entidade inativa."));
    const anterior = (
      await c.query(
        "SELECT id,hash,versao,resultado FROM gov_importacoes WHERE entidade=$1 AND canal=$2 AND (resultado->>'origem'=$3 OR resultado->>'jogo'=$4) ORDER BY versao DESC LIMIT 1",
        [e, canal, resumo.origem, d.jogo],
      )
    ).rows[0];
    if (anterior?.hash === hash)
      return { ...previa, id: anterior.id, repetido: true };
    exigir(
      !anterior ||
        (anterior.resultado.jogo === d.jogo &&
          anterior.resultado.origem === resumo.origem &&
          anterior.versao < d.revisao),
      "Conflito de origem ou versão. Confira a partida.",
    );
    const r = await c.query(
      "INSERT INTO gov_importacoes(entidade,canal,versao,hash,autor,estado,tentativas,resultado) VALUES($1,$2,$3,$4,$5,'conferência',1,$6) RETURNING id",
      [e, canal, d.revisao, hash, u.id, resumo],
    );
    const id = r.rows[0].id;
    await evento(c, u, e, "piloto", id, canal, {
      jogo: d.jogo,
      revisao: d.revisao,
    });
    return { ...previa, id, repetido: false };
  });
}
