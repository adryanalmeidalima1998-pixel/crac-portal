import { sql, rotaSaude, erroInterno } from '@/server/saude/sql'
import { NextResponse } from 'next/server'

// GET /api/photo-map → { map: { "nome canonical": "arquivo.png", ... } }
async function GET_() {
  try {
    const result = await sql`SELECT player_name, filename FROM player_photo_map`
    const map = {}
    result.rows.forEach(r => { map[r.player_name] = r.filename })
    return NextResponse.json({ map })
  } catch (err) {
    console.error('[GET /api/photo-map]', err)
    return NextResponse.json({ map: {}, error: erroInterno(err) }, { status: 500 })
  }
}

// POST /api/photo-map  body: { player_name, filename }  (filename null = remove)
async function POST_(request) {
  try {
    const { player_name, filename } = await request.json()
    if (!player_name) return NextResponse.json({ error: 'player_name obrigatório' }, { status: 400 })
    // Só aceita fotos guardadas no portal
    if (filename && !/^\/api\/fotos\/\d+(\?v=\d+)?$/.test(String(filename))) return NextResponse.json({ error: 'Foto inválida.' }, { status: 400 })

    if (!filename) {
      // Remover associação
      await sql`DELETE FROM player_photo_map WHERE player_name = ${player_name}`
      return NextResponse.json({ ok: true, removed: true })
    }

    // Upsert
    await sql`
      INSERT INTO player_photo_map (player_name, filename, updated_at)
      VALUES (${player_name}, ${filename}, NOW())
      ON CONFLICT (player_name) DO UPDATE
        SET filename   = EXCLUDED.filename,
            updated_at = NOW()
    `
    return NextResponse.json({ ok: true, player_name, filename })
  } catch (err) {
    console.error('[POST /api/photo-map]', err)
    return NextResponse.json({ error: erroInterno(err) }, { status: 500 })
  }
}

export const GET = rotaSaude(GET_, 'fotos')
export const POST = rotaSaude(POST_, 'fotos')
