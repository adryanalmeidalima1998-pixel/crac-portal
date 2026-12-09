import { sql, rotaSaude } from '@/server/saude/sql'

// Entrega a imagem da foto do atleta (só para quem entra na área de saúde).
async function GET_(request, { params }) {
  const { id } = await params
  if (!/^\d+$/.test(id)) return new Response('Foto inválida.', { status: 400 })
  const { rows } = await sql`SELECT mime, dados FROM player_photos WHERE id = ${parseInt(id)}`
  if (!rows[0]) return new Response('Foto não encontrada.', { status: 404 })
  return new Response(new Uint8Array(rows[0].dados), {
    headers: { 'Content-Type': rows[0].mime, 'Cache-Control': 'private, max-age=86400', 'X-Content-Type-Options': 'nosniff' },
  })
}
export const GET = rotaSaude(GET_, 'fotos')
