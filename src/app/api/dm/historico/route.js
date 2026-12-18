import { idsDm } from "@/server/saude/fisio";
import { NextResponse } from "next/server";
import { sql, rotaSaude, erroInterno } from "@/server/saude/sql";
import {
  limparRegistro,
  inserirRegistro,
  temporadaValida,
} from "@/server/saude/historico";
import { temporadaAtual } from "@/server/configuracao";
import { atletaPeloNome } from "@/server/saude/disponibilidade";

export const dynamic = "force-dynamic";

const temporadaDe = (req) =>
  temporadaValida(new URL(req.url).searchParams.get("temporada"));
const erro = (e, s = 500) =>
  NextResponse.json(
    { error: s === 500 ? erroInterno(e) : e.message || String(e) },
    { status: s },
  );
const COLS = `*, data_lesao::text AS data_lesao, data_entrada::text AS data_entrada, data_alta::text AS data_alta`;

async function GET_(request) {
  try {
    const ids = await idsDm();
    const temporada = await temporadaDe(request);
    const { rows } = await sql.query(
      `SELECT ${COLS} FROM dm_historico WHERE temporada = $1 AND ($2::int[] IS NULL OR atleta_id=ANY($2::int[])) ORDER BY COALESCE(data_lesao, data_entrada, data_alta) DESC NULLS LAST, id DESC`,
      [temporada, ids],
    );
    // Casos ainda abertos no DM (a lista de abertos é sempre a da temporada atual)
    const abertos =
      temporada === String(await temporadaAtual())
        ? (
            await sql.query(
              `SELECT *, data_lesao::text AS data_lesao, data_entrada::text AS data_entrada, previsao_retorno::text AS previsao_retorno, data_cirurgia::text AS data_cirurgia
         FROM dm_cases WHERE ($1::int[] IS NULL OR atleta_id=ANY($1::int[])) ORDER BY criado_em DESC`,
              [ids],
            )
          ).rows
        : [];
    return NextResponse.json({ temporada, registros: rows, abertos });
  } catch (e) {
    return erro(e, /Temporada/.test(e.message) ? 400 : 500);
  }
}

async function POST_(request) {
  try {
    const body = await request.json();
    const temporada = await temporadaValida(body.temporada);
    const r = limparRegistro(body);
    if (!r.jogador) return erro(new Error("Informe o atleta."), 400);
    const ids = await idsDm(),
      atleta = await atletaPeloNome(null, r.jogador);
    if (ids && !ids.includes(atleta))
      return erro(new Error("Confira atleta e entidade."), 403);
    const registro = await inserirRegistro(temporada, r, {
      origem: "manual",
      editado: true,
      atleta_id: atleta,
    });
    return NextResponse.json({ registro });
  } catch (e) {
    return erro(e, /Temporada/.test(e.message) ? 400 : 500);
  }
}

async function PUT_(request) {
  try {
    const body = await request.json();
    const temporada = await temporadaValida(body.temporada);
    const id = parseInt(body.id);
    if (!id) return erro(new Error("Registro inválido."), 400);
    const r = limparRegistro(body);
    if (!r.jogador) return erro(new Error("Informe o atleta."), 400);
    const ids = await idsDm(),
      atleta = await atletaPeloNome(null, r.jogador);
    if (ids && !ids.includes(atleta))
      return erro(new Error("Confira atleta e entidade."), 403);
    const { rows } = await sql.query(
      `UPDATE dm_historico SET
         jogador=$1, diagnostico=$2, parte_corporal=$3, tipo_lesao=$4, membro=$5, gravidade=$6, cirurgia=$7,
         data_lesao=$8, data_entrada=$9, data_alta=$10, dias_fora=$11, conduta=$12, observacoes=$13, estagio_final=$14,
         atleta_id=CASE WHEN jogador=$1 AND atleta_id IS NOT NULL THEN atleta_id ELSE $17 END,
         editado=TRUE, atualizado_em=NOW()
       WHERE id=$15 AND temporada=$16 AND ($18::int[] IS NULL OR atleta_id=ANY($18::int[])) RETURNING ${COLS}`,
      [
        r.jogador,
        r.diagnostico,
        r.parte_corporal,
        r.tipo_lesao,
        r.membro,
        r.gravidade,
        r.cirurgia,
        r.data_lesao,
        r.data_entrada,
        r.data_alta,
        r.dias_fora,
        r.conduta,
        r.observacoes,
        r.estagio_final,
        id,
        temporada,
        atleta,
        ids,
      ],
    );
    if (!rows.length) return erro(new Error("Registro não encontrado."), 404);
    return NextResponse.json({ registro: rows[0] });
  } catch (e) {
    return erro(e, /Temporada/.test(e.message) ? 400 : 500);
  }
}

async function DELETE_(request) {
  try {
    const ids = await idsDm();
    const temporada = await temporadaDe(request);
    const id = parseInt(new URL(request.url).searchParams.get("id"));
    if (!id) return erro(new Error("Registro inválido."), 400);
    await sql.query(
      `DELETE FROM dm_historico WHERE id=$1 AND temporada=$2 AND ($3::int[] IS NULL OR atleta_id=ANY($3::int[]))`,
      [id, temporada, ids],
    );
    return NextResponse.json({ ok: true });
  } catch (e) {
    return erro(e, /Temporada/.test(e.message) ? 400 : 500);
  }
}

export const GET = rotaSaude(GET_, "historico");
export const POST = rotaSaude(POST_, "historico");
export const PUT = rotaSaude(PUT_, "historico");
export const DELETE = rotaSaude(DELETE_, "historico");
