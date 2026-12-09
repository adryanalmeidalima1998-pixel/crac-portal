// Acesso ao banco do scouting. O portal é de um clube só: não há isolamento entre clientes,
// então withTenant é só uma transação (o tenantId fica nas linhas por compatibilidade).
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "./schema";

export type Db = NodePgDatabase<typeof schema> & { $client: pg.Pool };
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

export function createDb(connectionString: string): Db {
  const pool = new pg.Pool({ connectionString, max: 4, idleTimeoutMillis: 10_000 });
  return drizzle(pool, { schema });
}

export async function withTenant<T>(db: Db, _tenantId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(fn);
}

export async function withPlatform<T>(db: Db, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(fn);
}
