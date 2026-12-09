import 'server-only'
import { queryDatasTexto } from '@/server/db'

/**
 * Consultas das rotas trazidas do CIG. Os valores do template viram parâmetros
 * ($1, $2...): nunca são colados no texto do SQL.
 */
async function run(strings, values) {
  const text = strings.reduce((a, s, i) => a + s + (i < values.length ? `$${i + 1}` : ''), '')
  return queryDatasTexto(text, values)
}

/** Formato do @vercel/postgres: devolve { rows, rowCount }. */
export const sql = Object.assign(
  async (strings, ...values) => {
    const r = await run(strings, values)
    return { rows: r.rows, rowCount: r.rowCount }
  },
  { query: async (text, params = []) => { const r = await queryDatasTexto(text, params); return { rows: r.rows, rowCount: r.rowCount } } },
)

/** Formato do driver serverless da Neon: devolve só as linhas. */
export async function sqlRows(strings, ...values) {
  return (await run(strings, values)).rows
}
