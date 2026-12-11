import { NextResponse } from 'next/server'
import { sql, rotaSaude, erroInterno } from '@/server/saude/sql'

async function DELETE_(request, { params }) {
  try {
    const { id } = await params
    if (!/^\d+$/.test(id)) return NextResponse.json({ error: 'Foto inválida.' }, { status: 400 })
    await sql`DELETE FROM player_photos WHERE id = ${parseInt(id)}`
    return NextResponse.json({ ok: true })
  } catch (err) {
    return NextResponse.json({ error: erroInterno(err) }, { status: 500 })
  }
}
export const DELETE = rotaSaude(DELETE_, 'fotos')
