import "server-only";
import { createDb, type Db } from "./core";

declare global {
  var __cracScoutDb: Db | undefined;
}

export function db(): Db {
  if (!globalThis.__cracScoutDb) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL não configurada");
    globalThis.__cracScoutDb = createDb(url);
  }
  return globalThis.__cracScoutDb;
}

export { withTenant, withPlatform } from "./core";
