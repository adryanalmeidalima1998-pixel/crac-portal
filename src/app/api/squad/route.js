import { sql, rotaSaude, erroInterno } from '@/server/saude/sql'
import { NextResponse } from 'next/server'
import { posicaoElenco } from '@/lib/futebol/posicoes'
import { usuarioAtual } from '@/server/auth'
import { atletasVisiveis, vincularNovoAtleta } from '@/server/futebol/elenco'


async function GET_() {
  try {
    // A comissão técnica vê só os atletas das equipes em que está (Etapa 9); os demais perfis, o elenco todo.
    const visiveis = await atletasVisiveis(await usuarioAtual())
    const result = visiveis === null
      ? await sql`SELECT s.*, (SELECT e.nome FROM fut_vinculos v JOIN fut_equipes e ON e.id = v.equipe_id WHERE v.atleta_id = s.id AND v.fim IS NULL) equipe FROM squad s ORDER BY posicao, nome`
      : await sql`SELECT s.*, (SELECT e.nome FROM fut_vinculos v JOIN fut_equipes e ON e.id = v.equipe_id WHERE v.atleta_id = s.id AND v.fim IS NULL) equipe FROM squad s WHERE s.id = ANY(${visiveis}::int[]) ORDER BY posicao, nome`
    return NextResponse.json({ players: result.rows })
  } catch (err) {
    return NextResponse.json({ players: [], error: erroInterno(err) }, { status: 500 })
  }
}

async function POST_(request) {
  try {
    const body = await request.json()
    const {
      nome, posicao, numero, altura, peso,
      pe_dominante, data_nascimento, contrato_inicio, contrato_fim, ativo = true
    } = body

    if (!nome?.trim()) {
      return NextResponse.json({ error: 'Nome é obrigatório.' }, { status: 400 })
    }

    const numInt  = (v) => { const n = parseInt(v);  return !isNaN(n) && v !== '' && v != null ? n    : null }
    const numFlt  = (v) => { const n = parseFloat(String(v).replace(',','.')); return !isNaN(n) && v !== '' && v != null ? n : null }

    const result = await sql`
      INSERT INTO squad (nome, posicao, numero, altura, peso, pe_dominante, data_nascimento, contrato_inicio, contrato_fim, ativo)
      VALUES (
        ${nome.trim()},
        ${posicaoElenco(posicao)},
        ${numInt(numero)},
        ${numFlt(altura)},
        ${numFlt(peso)},
        ${pe_dominante || null},
        ${data_nascimento || null},
        ${contrato_inicio || null},
        ${contrato_fim || null},
        ${ativo}
      )
      RETURNING *
    `
    // Atleta novo entra numa equipe (a informada ou o Profissional), sem cadastro paralelo.
    await vincularNovoAtleta(await usuarioAtual(), result.rows[0].id, body.equipe_id || null).catch((e) => console.error('[elenco] vínculo', e))
    return NextResponse.json({ player: result.rows[0] })
  } catch (err) {
    return NextResponse.json({ error: erroInterno(err) }, { status: 500 })
  }
}

export const GET = rotaSaude(GET_, 'elenco')
export const POST = rotaSaude(POST_, 'elenco')
