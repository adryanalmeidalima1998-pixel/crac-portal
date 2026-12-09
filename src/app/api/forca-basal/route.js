import { sql, rotaSaude, erroInterno } from '@/server/saude/sql'
import { NextResponse } from 'next/server'

// ── Absoluta da Apresentação = (E+D)/2 no primeiro dia da temporada ──────────
// FIXO para sempre. Roda no GET toda vez para garantir consistência.


// No CRAC a força da apresentação é lançada pela própria tela (sem lista fixa de atletas).
const SEED_APRESENTACAO = []

async function syncApresentacao() {
  // Sempre faz upsert do absoluta_apresentacao — é fixo e nunca deve mudar por lógica de jogo
  // Usa ON CONFLICT para não sobrescrever basal (campo separado)
  for (const { jogador, absoluta } of SEED_APRESENTACAO) {
    await sql`
      INSERT INTO forca_basal (jogador, absoluta_apresentacao)
      VALUES (${jogador}, ${absoluta})
      ON CONFLICT (jogador) DO UPDATE
        SET absoluta_apresentacao = ${absoluta}
    `
  }
}

async function GET_() {
  try {
    await syncApresentacao()
    const result = await sql`SELECT * FROM forca_basal ORDER BY jogador ASC`
    return NextResponse.json({ basals: result.rows })
  } catch (e) {
    return NextResponse.json({ error: erroInterno(e) }, { status: 500 })
  }
}

async function POST_(request) {
  try {
    const body = await request.json()

    // Atualiza basal pós-jogo: usa GREATEST para nunca diminuir
    if (body.type === 'update_basal') {
      const { jogador, basal } = body
      if (!jogador || basal === undefined)
        return NextResponse.json({ error: 'jogador e basal obrigatórios' }, { status: 400 })
      await sql`
        INSERT INTO forca_basal (jogador, basal, atualizado_em)
        VALUES (${jogador}, ${basal}, NOW())
        ON CONFLICT (jogador) DO UPDATE
          SET basal = GREATEST(COALESCE(forca_basal.basal, 0), ${basal}),
              atualizado_em = NOW()
      `
      return NextResponse.json({ ok: true })
    }

    // Atualiza absoluta da apresentação manualmente (caso especial)
    if (body.type === 'update_apresentacao') {
      const { jogador, absoluta } = body
      if (!jogador || absoluta === undefined)
        return NextResponse.json({ error: 'jogador e absoluta obrigatórios' }, { status: 400 })
      await sql`
        INSERT INTO forca_basal (jogador, absoluta_apresentacao, atualizado_em)
        VALUES (${jogador}, ${absoluta}, NOW())
        ON CONFLICT (jogador) DO UPDATE
          SET absoluta_apresentacao = ${absoluta}, atualizado_em = NOW()
      `
      return NextResponse.json({ ok: true })
    }

    return NextResponse.json({ error: 'type inválido' }, { status: 400 })
  } catch (e) {
    return NextResponse.json({ error: erroInterno(e) }, { status: 500 })
  }
}

export const GET = rotaSaude(GET_, 'forca')
export const POST = rotaSaude(POST_, 'forca')
