import 'server-only'
import { NextResponse } from 'next/server'
import { pode, registrar, usuarioAtual } from '@/server/auth'

/**
 * Protege as rotas de Comparação e Monitoramento. Sem acesso ao scouting a rota
 * "não existe" (404); quem só consulta não grava; gravações vão para a auditoria.
 */
export function rotaCig(fn) {
  return async (req, ctx) => {
    const u = await usuarioAtual()
    if (!u) return NextResponse.json({ error: 'Sessão expirada. Entre de novo.' }, { status: 401 })
    if (!pode(u, 'scouting')) return NextResponse.json({ error: 'Não encontrado.' }, { status: 404 })
    const escreve = req.method !== 'GET' && req.method !== 'HEAD'
    if (escreve && !pode(u, 'scouting', 'editar')) return NextResponse.json({ error: 'Seu perfil é só de consulta.' }, { status: 403 })
    try {
      const res = await fn(req, ctx)
      if (escreve && res.ok) {
        const url = new URL(req.url)
        await registrar(u.id, `scouting.${req.method.toLowerCase()}`, url.pathname).catch(() => {})
      }
      return res
    } catch (e) {
      console.error('[cig]', e)
      return NextResponse.json({ error: 'Não foi possível concluir. Tente de novo.' }, { status: 500 })
    }
  }
}
