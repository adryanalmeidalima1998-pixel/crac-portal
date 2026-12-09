import { rotaCig } from '@/cig/rota'
import { sql } from '@/cig/db'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

async function ensureTable() {
}

const noStore = { 'Cache-Control': 'no-store, max-age=0' }

async function _GET(request) {
  try {
    const { searchParams } = new URL(request.url)
    const id = searchParams.get('id')

    if (id) {
      const result = await sql`
        SELECT id, titulo, atleta_a, atleta_b, payload, created_at, updated_at
        FROM comparacoes_atletas
        WHERE id = ${id}
        LIMIT 1
      `
      const item = result.rows[0]
      if (!item) return Response.json({ error: 'Comparação não encontrada.' }, { status: 404, headers: noStore })
      return Response.json({ comparison: item }, { headers: noStore })
    }

    const result = await sql`
      SELECT id, titulo, atleta_a, atleta_b, created_at, updated_at
      FROM comparacoes_atletas
      ORDER BY updated_at DESC
      LIMIT 100
    `
    return Response.json({ comparisons: result.rows }, { headers: noStore })
  } catch (error) {
    return Response.json({ error: error.message || 'Erro ao carregar comparações.' }, { status: 500, headers: noStore })
  }
}

async function _POST(request) {
  try {
    const body = await request.json()
    const id = body?.id || null
    const payload = body?.payload && typeof body.payload === 'object' ? body.payload : {}
    const atletaA = String(payload?.athleteA?.name || '').trim()
    const atletaB = String(payload?.athleteB?.name || '').trim()
    const titulo = String(body?.titulo || `Comparação - ${atletaA || 'Atleta A'} x ${atletaB || 'Atleta B'}`).trim()
    const payloadJson = JSON.stringify(payload)

    if (id) {
      const result = await sql`
        UPDATE comparacoes_atletas
        SET titulo = ${titulo},
            atleta_a = ${atletaA || null},
            atleta_b = ${atletaB || null},
            payload = ${payloadJson}::jsonb,
            updated_at = NOW()
        WHERE id = ${id}
        RETURNING id, titulo, atleta_a, atleta_b, created_at, updated_at
      `
      if (!result.rows[0]) return Response.json({ error: 'Comparação não encontrada.' }, { status: 404, headers: noStore })
      return Response.json({ success: true, comparison: result.rows[0] }, { headers: noStore })
    }

    const result = await sql`
      INSERT INTO comparacoes_atletas (titulo, atleta_a, atleta_b, payload)
      VALUES (${titulo}, ${atletaA || null}, ${atletaB || null}, ${payloadJson}::jsonb)
      RETURNING id, titulo, atleta_a, atleta_b, created_at, updated_at
    `
    return Response.json({ success: true, comparison: result.rows[0] }, { status: 201, headers: noStore })
  } catch (error) {
    return Response.json({ error: error.message || 'Erro ao salvar comparação.' }, { status: 500, headers: noStore })
  }
}

async function _DELETE(request) {
  try {
    const { searchParams } = new URL(request.url)
    const id = searchParams.get('id')
    if (!id) return Response.json({ error: 'ID obrigatório.' }, { status: 400, headers: noStore })
    await sql`DELETE FROM comparacoes_atletas WHERE id = ${id}`
    return Response.json({ success: true }, { headers: noStore })
  } catch (error) {
    return Response.json({ error: error.message || 'Erro ao excluir comparação.' }, { status: 500, headers: noStore })
  }
}

export const GET = rotaCig(_GET)
export const POST = rotaCig(_POST)
export const DELETE = rotaCig(_DELETE)
