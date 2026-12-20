// O build de uma branch nunca deve migrar o banco usado pelo clube.
import { migrate } from "./migrate";

const url = process.env.DATABASE_URL ?? "";
const host = process.env.MIGRAR_DB_HOST?.trim().toLowerCase();
const destino = URL.canParse(url) ? new URL(url) : null;
if (
  process.env.VERCEL_ENV !== "production" ||
  process.env.MIGRAR_NO_BUILD !== "1"
) {
  console.log("Migrações automáticas desativadas neste ambiente.");
} else if (
  !host ||
  !destino ||
  !["postgresql:", "postgres:"].includes(destino.protocol) ||
  destino.hostname.toLowerCase() !== host ||
  destino.searchParams.has("host") ||
  destino.searchParams.has("hostaddr")
) {
  console.error(
    "Destino das migrações divergente. Revise MIGRAR_DB_HOST e DATABASE_URL.",
  );
  process.exitCode = 1;
} else {
  migrate(url)
    .then(() => console.log("Migrações concluídas."))
    .catch(() => {
      console.error("Erro ao aplicar migrações. Verifique o banco autorizado.");
      process.exitCode = 1;
    });
}
