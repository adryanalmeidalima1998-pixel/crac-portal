import { NextResponse } from 'next/server'
import { pode, usuarioAtual } from '@/server/auth'

export const dynamic = 'force-dynamic'

export async function GET() {
  const u = await usuarioAtual()
  if (!u || !pode(u, 'scouting')) return NextResponse.json({ error: 'Não encontrado.' }, { status: 404 })
  return NextResponse.json({ nome: u.nome, editar: pode(u, 'scouting', 'editar') }, { headers: { 'Cache-Control': 'private, no-store' } })
}
