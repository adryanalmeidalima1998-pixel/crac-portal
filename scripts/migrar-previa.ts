// Publicar o código e autorizar a migração são decisões separadas.
// Nunca registre URLs, usuários, hosts ou mensagens do cliente de banco nos logs.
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
  !destino ||
  !["postgresql:", "postgres:"].includes(destino.protocol) ||
  !destino.hostname ||
  destino.searchParams.has("host") ||
  destino.searchParams.has("hostaddr")
) {
  console.error(
    "Conexão de produção inválida ou com destino ambíguo. Revise DATABASE_URL.",
  );
  process.exitCode = 1;
} else if (!host || destino.hostname.toLowerCase() !== host) {
  // A aplicação lida com a ausência de 060/061. Não tente outro banco.
  console.warn(
    "Migrações suspensas. Confirme MIGRAR_DB_HOST e DATABASE_URL em Production. Nenhuma migração foi executada.",
  );
} else {
  migrate(url)
    .then(() => console.log("Migrações concluídas."))
    .catch(() => {
      // Falha real após iniciar o processo deve continuar impedindo a publicação.
      console.error("Erro ao aplicar migrações. Verifique o banco autorizado.");
      process.exitCode = 1;
    });
}
