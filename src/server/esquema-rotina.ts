import "server-only";
import { query } from "./db";
export async function rotinaDisponivel() {
  const [r] = await query<{
    pronto: boolean;
  }>(`SELECT to_regclass('rotina_protocolos') IS NOT NULL
    AND to_regclass('rotina_despachos') IS NOT NULL AS pronto`);
  return r?.pronto === true;
}
