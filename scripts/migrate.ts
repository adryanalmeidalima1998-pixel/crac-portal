// Aplica db/migrations/*.sql em ordem, uma vez cada (tabela _migracoes).
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import pg from "pg";

export async function migrate(url: string) {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    await client.query("CREATE TABLE IF NOT EXISTS _migracoes (nome text PRIMARY KEY, aplicada_em timestamptz NOT NULL DEFAULT now())");
    const done = new Set((await client.query("SELECT nome FROM _migracoes")).rows.map((r) => r.nome));
    const dir = path.join(process.cwd(), "db", "migrations");
    for (const file of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
      if (done.has(file)) continue;
      await client.query("BEGIN");
      try {
        await client.query(readFileSync(path.join(dir, file), "utf8"));
        await client.query("INSERT INTO _migracoes (nome) VALUES ($1)", [file]);
        await client.query("COMMIT");
        console.log("aplicada:", file);
      } catch (e) {
        await client.query("ROLLBACK");
        throw e;
      }
    }
  } finally {
    await client.end();
  }
}

if (process.argv[1]?.endsWith("migrate.ts")) {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL não configurada");
  migrate(url).catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
