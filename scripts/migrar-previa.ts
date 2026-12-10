// Migrations automáticas só na prévia da Vercel, no banco de prévia (cópia do Neon), nunca em produção.
// Roda no build (script vercel-build) e só age com as duas travas: MIGRAR_PREVIA=1 e o host do banco igual a
// PREVIA_DB_HOST. Essas variáveis existem só no projeto crac-portal-previa da Vercel; no projeto de produção
// (crac-portal) não existem, e aí não faz nada e o build segue normal.
import { migrate } from "./migrate";

const url = process.env.DATABASE_URL ?? "";
const host = process.env.PREVIA_DB_HOST ?? "";
const ok = process.env.MIGRAR_PREVIA === "1" && host.length > 8 && url.includes(host);
if (!ok) {
  console.log("migrar-previa: fora da prévia, nenhuma migration aplicada.");
} else {
  migrate(url)
    .then(() => console.log("migrar-previa: banco de prévia em dia."))
    .catch((e) => { console.error(e); process.exit(1); });
}
