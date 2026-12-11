import { sql, rotaSaude, erroInterno } from '@/server/saude/sql'
import { NextResponse } from 'next/server'
import { posicaoElenco } from '@/lib/futebol/posicoes'

async function PUT_(request, context) {
  try {
    // Next.js 15+: params é uma Promise — precisa de await
    const { id: rawId } = await context.params
    const id = parseInt(rawId)
    const body = await request.json()
    const {
      nome, posicao, numero, altura, peso,
      pe_dominante, data_nascimento, contrato_inicio, contrato_fim, ativo
    } = body

    if (!nome?.trim()) {
      return NextResponse.json({ error: 'Nome é obrigatório.' }, { status: 400 })
    }

    const numInt  = (v) => { const n = parseInt(v);  return !isNaN(n) && v !== '' && v != null ? n    : null }
    const numFlt  = (v) => { const n = parseFloat(String(v).replace(',','.')); return !isNaN(n) && v !== '' && v != null ? n : null }

    const result = await sql`
      UPDATE squad SET
        nome            = ${nome.trim()},
        posicao         = ${posicaoElenco(posicao)},
        numero          = ${numInt(numero)},
        altura          = ${numFlt(altura)},
        peso            = ${numFlt(peso)},
        pe_dominante    = ${pe_dominante || null},
        data_nascimento = ${data_nascimento || null},
        contrato_inicio = ${contrato_inicio || null},
        contrato_fim    = ${contrato_fim || null},
        ativo           = ${ativo !== undefined ? ativo : true}
      WHERE id = ${id}
      RETURNING *
    `
    if (result.rows.length === 0) {
      return NextResponse.json({ error: 'Atleta não encontrado.' }, { status: 404 })
    }
    return NextResponse.json({ player: result.rows[0] })
  } catch (err) {
    return NextResponse.json({ error: erroInterno(err) }, { status: 500 })
  }
}

async function DELETE_(request, context) {
  try {
    // Next.js 15+: params é uma Promise — precisa de await
    const { id: rawId } = await context.params
    const id = parseInt(rawId)
    await sql`DELETE FROM squad WHERE id = ${id}`
    return NextResponse.json({ ok: true })
  } catch (err) {
    return NextResponse.json({ error: erroInterno(err) }, { status: 500 })
  }
}

export const PUT = rotaSaude(PUT_, 'elenco')
export const DELETE = rotaSaude(DELETE_, 'elenco')
