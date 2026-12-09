import "server-only";
import { Pool, types as pgTypes, type PoolClient, type QueryResultRow } from "pg";

let pool: Pool | null = null;

function getPool(): Pool {
  if (!pool) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL não configurada");
    pool = new Pool({ connectionString: url, max: 5, idleTimeoutMillis: 10_000 });
  }
  return pool;
}

/** Consulta parametrizada ($1, $2...). Nunca monte SQL concatenando texto do usuário. */
export async function query<T extends QueryResultRow = QueryResultRow>(text: string, params: unknown[] = []): Promise<T[]> {
  const res = await getPool().query<T>(text, params as unknown[]);
  return res.rows;
}

export async function one<T extends QueryResultRow = QueryResultRow>(text: string, params: unknown[] = []): Promise<T | null> {
  return (await query<T>(text, params))[0] ?? null;
}

/** Executa várias operações numa transação: ou grava tudo, ou nada. */
export async function transaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const out = await fn(client);
    await client.query("COMMIT");
    return out;
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}

/** Só para testes: troca o pool por outro banco. */
export function __setPool(p: Pool | null) {
  pool = p;
}

/** Fecha as conexões (para scripts de terminal). */
export async function encerrarPool() {
  if (pool) await pool.end();
  pool = null;
}

// Datas (tipo date) chegam como texto AAAA-MM-DD, sem conversão de fuso.
const tiposTexto = {
  getTypeParser: (oid: number, format?: "text" | "binary") => (oid === 1082 ? (v: string) => v : pgTypes.getTypeParser(oid, format as "text")),
};

/** Consulta com datas como texto, no formato que as telas do DM esperam. */
export async function queryDatasTexto<T extends QueryResultRow = QueryResultRow>(text: string, params: unknown[] = []) {
  return getPool().query<T>({ text, values: params as unknown[], types: tiposTexto as never });
}
