import "server-only";
import type { PoolClient } from "pg";

/** Próximo número de documento (CP-2027-0001, RC-2027-0001...), dentro da transação que grava o documento. */
export async function proximoNumero(c: PoolClient, prefixo: string, ano: number) {
  const r = await c.query<{ ultimo: number }>(
    `INSERT INTO documento_sequencias (prefixo, ano, ultimo) VALUES ($1, $2, 1)
     ON CONFLICT (prefixo, ano) DO UPDATE SET ultimo = documento_sequencias.ultimo + 1 RETURNING ultimo`,
    [prefixo, ano],
  );
  return `${prefixo}-${ano}-${String(r.rows[0].ultimo).padStart(4, "0")}`;
}

/** Código sem ano (IM-0001, BP-0001) para cadastros permanentes: mesma tabela de sequências, ano 0. */
export async function proximoCodigo(c: PoolClient, prefixo: string) {
  const r = await c.query<{ ultimo: number }>(
    `INSERT INTO documento_sequencias (prefixo, ano, ultimo) VALUES ($1, 0, 1)
     ON CONFLICT (prefixo, ano) DO UPDATE SET ultimo = documento_sequencias.ultimo + 1 RETURNING ultimo`,
    [prefixo],
  );
  return `${prefixo}-${String(r.rows[0].ultimo).padStart(4, "0")}`;
}
