import { sql, rotaSaude, erroInterno } from '@/server/saude/sql'
import { NextResponse } from 'next/server'


async function GET_() {
  try {
    const result = await sql`
      SELECT * FROM squad ORDER BY posicao, nome
    `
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
        ${posicao || null},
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
    return NextResponse.json({ player: result.rows[0] })
  } catch (err) {
    return NextResponse.json({ error: erroInterno(err) }, { status: 500 })
  }
}

export const GET = rotaSaude(GET_, 'elenco')
export const POST = rotaSaude(POST_, 'elenco')
