import { sql } from '@/cig/db'

/* ─── Normalização de nome ──────────────────────────────────────────
   Converte "Bruninho", "bruninho", "Brùninho" → "bruninho"
   Usado para match cross-módulo sem depender de ID externo.
──────────────────────────────────────────────────────────────────── */
export function normNome(s) {
  return (s || '')
    .toLowerCase()
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
}

/* ─── Garante tabela cig_jogadores + migrações ─────────────────────
   Chamada no início de qualquer route que usa esta lib.
──────────────────────────────────────────────────────────────────── */
export async function ensureCigJogadores() {
  // Migrações seguras nas tabelas existentes
}

/* ─── findOrCreateJogador ──────────────────────────────────────────
   Upsert pelo par (nome_norm, clube). Retorna o id do registro.
   Nunca joga exceção — se falhar, retorna null (non-blocking).
──────────────────────────────────────────────────────────────────── */
export async function findOrCreateJogador(nome, clube = '', posicao = '') {
  const nn = normNome(nome)
  const cb = (clube || '').trim()
  if (!nn) return null
  try {
    const row = await sql`
      INSERT INTO cig_jogadores (nome, nome_norm, clube, posicao)
      VALUES (${nome.trim()}, ${nn}, ${cb}, ${posicao || null})
      ON CONFLICT (nome_norm, clube) DO UPDATE SET
        posicao    = COALESCE(NULLIF(${posicao || ''}, ''), cig_jogadores.posicao),
        updated_at = NOW()
      RETURNING id
    `
    return row.rows[0]?.id ?? null
  } catch (_) {
    return null
  }
}
