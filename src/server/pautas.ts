import "server-only";
import { z } from "zod";
import type { Usuario } from "./auth";
import { transaction } from "./db";
import {
  autorizar,
  campo,
  texto,
  id,
  dia,
  auditar,
  ErroRotina,
} from "./rotinas";
import { hojeBR } from "@/lib/periodo";
import { idsEntidades } from "./entidades";
const fases = ["pauta", "produção", "revisão", "programação", "publicação"];
export async function gravarPauta(u: Usuario, op: string, f: FormData) {
  autorizar(u, "com.pautas", "programar");
  const ents = await idsEntidades(u);
  await transaction(async (c) => {
    let alvo: string;
    if (op === "criar") {
      const evento = campo(f, "evento") || null,
        contra = campo(f, "contrapartida") || null;
      const entidade = id(f, "entidade");
      if (!ents.includes(entidade))
        throw new ErroRotina("Entidade fora do acesso.");
      if (
        evento &&
        !(
          await c.query(
            "SELECT 1 FROM com_eventos WHERE id=$1 AND entidade=$2",
            [evento, entidade],
          )
        ).rowCount
      )
        throw new ErroRotina("Evento de outra entidade.");
      if (
        contra &&
        !(
          await c.query(
            "SELECT 1 FROM com_contrapartidas cp JOIN com_oportunidades o ON o.id=cp.oportunidade_id WHERE cp.id=$1 AND o.entidade_id=$2 AND cp.status NOT IN ('entregue','cancelada')",
            [contra, entidade],
          )
        ).rowCount
      )
        throw new ErroRotina("Contrapartida de outra entidade.");
      const anexo = campo(f, "anexo");
      alvo = (
        await c.query(
          "INSERT INTO com_pautas(titulo,canal,responsavel,dia,jogo,evento,contrapartida,anexo,entidade) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id",
          [
            texto(f, "titulo"),
            texto(f, "canal"),
            id(f, "responsavel"),
            dia(f, "dia"),
            campo(f, "jogo") || null,
            evento,
            contra,
            anexo ? z.url({ protocol: /^https$/ }).parse(anexo) : null,
            entidade,
          ],
        )
      ).rows[0].id;
    } else if (op === "avancar") {
      alvo = id(f, "id");
      const p = (
        await c.query(
          "SELECT * FROM com_pautas WHERE id=$1 AND entidade=ANY($2) FOR UPDATE",
          [alvo, ents],
        )
      ).rows[0];
      if (!p || p.fase !== campo(f, "fase"))
        throw new ErroRotina("A pauta foi atualizada. Confira a fase atual.");
      const prox = fases[fases.indexOf(p.fase) + 1];
      if (!prox) throw new ErroRotina("Pauta já publicada.");
      if (prox === "programação") autorizar(u, "com.pautas", "autorizar");
      const evidencia =
        prox === "publicação"
          ? z
              .url({ protocol: /^https$/ })
              .max(500)
              .parse(campo(f, "evidencia"))
          : null;
      const data = evidencia ? hojeBR().iso : null;
      if (evidencia && p.contrapartida) {
        const r = await c.query(
          "UPDATE com_contrapartidas SET status='entregue',entregue_em=$2,evidencia=$3 WHERE id=$1 AND status IN ('prevista','em_execucao')",
          [p.contrapartida, data, evidencia],
        );
        if (!r.rowCount)
          throw new ErroRotina("Contrapartida já encerrada no CRM.");
      }
      await c.query(
        "UPDATE com_pautas SET fase=$2,aprovado_por=CASE WHEN $2='programação' THEN $3 ELSE aprovado_por END,evidencia=$4,publicado_em=$5 WHERE id=$1",
        [alvo, prox, u.id, evidencia, data],
      );
    } else throw new ErroRotina("Operação inválida.");
    await auditar(c, u, "comunicacao." + op, alvo);
  });
}
