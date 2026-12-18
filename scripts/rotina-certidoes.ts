import pg from "pg";
async function rotina() {
  if (
    !process.env.DATABASE_URL ||
    process.env.ROTINA_CERTIDOES !== "habilitada"
  )
    throw new Error("Rotina desativada.");
  const db = new pg.Client({
    connectionString: process.env.DATABASE_URL,
    connectionTimeoutMillis: 5000,
    statement_timeout: 15000,
  });
  await db.connect();
  try {
    const ids = await db.query("SELECT id FROM entidades WHERE ativa");
    let falhas = 0,
      total = 0;
    for (const x of ids.rows) {
      try {
        total += Number(
          (await db.query("SELECT gov_verificar_certidoes($1) n", [x.id]))
            .rows[0].n,
        );
      } catch {
        falhas++;
      }
    }
    console.log(
      JSON.stringify({ entidades: ids.rowCount, pendencias: total, falhas }),
    );
    if (falhas) process.exitCode = 1;
  } finally {
    await db.end();
  }
}
rotina().catch(() => {
  console.error(
    "Rotina indisponível. Verifique configuração e execute a conferência manual.",
  );
  process.exitCode = 1;
});
