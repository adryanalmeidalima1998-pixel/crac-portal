// Migrations no build da Vercel (script vercel-build), antes do next build.
// Só age com duas travas: MIGRAR_NO_BUILD=1 e o host do banco igual a MIGRAR_DB_HOST (aceita também os nomes
// antigos MIGRAR_PREVIA e PREVIA_DB_HOST). Sem essas variáveis no projeto, não faz nada e o build segue normal.
// Cada migration roda uma vez, numa transação, e fica registrada em _migracoes (scripts/migrate.ts).
import { migrate } from "./migrate";

const url = process.env.DATABASE_URL ?? "";
const liga = process.env.MIGRAR_NO_BUILD ?? process.env.MIGRAR_PREVIA;
const host = process.env.MIGRAR_DB_HOST ?? process.env.PREVIA_DB_HOST ?? "";
if (liga !== "1" || host.length < 8 || !url.includes(host)) {
  console.log("migrar: variáveis de migração ausentes, nenhuma migration aplicada.");
} else {
  migrate(url)
    .then(() => console.log("migrar: banco em dia."))
    .catch((e) => { console.error(e); process.exit(1); });
}
