import { NextResponse } from 'next/server'
import { usuarioAtual } from '@/server/auth'
import { atletasVisiveis } from '@/server/futebol/elenco'
import { sql, rotaSaude, erroInterno } from '@/server/saude/sql'

const idValido = id => Number.isInteger(id) && id > 0 && id <= 2147483647

async function POST_(request) {
  const body = await request.json().catch(() => null)
  const { atleta_id, foto_id } = body ?? {}
  if (!idValido(atleta_id)) return NextResponse.json({ error: 'Informe o ID do cadastro do atleta.' }, { status: 400 })
  if (foto_id !== null && !idValido(foto_id)) return NextResponse.json({ error: 'Foto inválida.' }, { status: 400 })

  try {
    const visiveis = await atletasVisiveis(await usuarioAtual())
    const { rows } = await sql`
      UPDATE squad SET foto_id = ${foto_id}
      WHERE id = ${atleta_id} AND (${visiveis}::int[] IS NULL OR id = ANY(${visiveis}::int[]))
      RETURNING id AS atleta_id, foto_id`
    if (!rows[0]) return NextResponse.json({ error: 'Cadastro do atleta não encontrado.' }, { status: 404 })
    return NextResponse.json(rows[0])
  } catch (err) {
    if (err.constraint === 'squad_foto_id_key') {
      return NextResponse.json({ error: 'Esta foto já está vinculada a outro atleta. Escolha outra foto ou remova o vínculo no outro cadastro.' }, { status: 409 })
    }
    if (err.constraint === 'squad_foto_id_fkey') {
      return NextResponse.json({ error: 'Esta foto foi removida da galeria.' }, { status: 404 })
    }
    return NextResponse.json({ error: erroInterno(err) }, { status: 500 })
  }
}

export const POST = rotaSaude(POST_, 'fotos')
