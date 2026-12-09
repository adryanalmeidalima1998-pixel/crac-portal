import { sql, rotaSaude, erroInterno } from '@/server/saude/sql'
import { NextResponse } from 'next/server'

// Dados iniciais da planilha CMJ Paulista 2026 (2)



// Calcula DP do grupo a partir dos basais armazenados
function calcDP(rows) {
  if (rows.length < 2) return 5.03 // fallback
  const vals = rows.map(r => parseFloat(r.basal))
  const mean = vals.reduce((a, b) => a + b, 0) / vals.length
  const variance = vals.reduce((s, v) => s + (v - mean) ** 2, 0) / (vals.length - 1)
  return Math.sqrt(variance)
}

async function GET_() {
  try {
    const result = await sql`SELECT * FROM cmj_basal ORDER BY jogador ASC`
    const dp = calcDP(result.rows)
    return NextResponse.json({ basals: result.rows, dp })
  } catch (e) {
    return NextResponse.json({ error: erroInterno(e) }, { status: 500 })
  }
}

async function POST_(request) {
  try {
    const { jogador, basal } = await request.json()
    if (!jogador || basal === undefined) {
      return NextResponse.json({ error: 'jogador e basal obrigatórios' }, { status: 400 })
    }
    await sql`
      INSERT INTO cmj_basal (jogador, basal, atualizado_em)
      VALUES (${jogador}, ${basal}, NOW())
      ON CONFLICT (jogador) DO UPDATE
        SET basal = ${basal}, atualizado_em = NOW()
    `
    const all = await sql`SELECT * FROM cmj_basal`
    const dp = calcDP(all.rows)
    return NextResponse.json({ ok: true, dp })
  } catch (e) {
    return NextResponse.json({ error: erroInterno(e) }, { status: 500 })
  }
}

export const GET = rotaSaude(GET_, 'cmj')
export const POST = rotaSaude(POST_, 'cmj')
