import "server-only";
import { CigError, q, sql, uuid } from "./server";
import { validateRecord } from "./shared/workspace";

/** Tipos de registro guardados em cig_records. */
export const KINDS = ["reports", "observations"] as const;
export type Kind = (typeof KINDS)[number];

export function kindOf(value: string): Kind {
  if (!(KINDS as readonly string[]).includes(value)) throw new CigError("Área não encontrada.", 404);
  return value as Kind;
}

type Row = { id: string; data: Record<string, unknown>; revision: number; created_at: string; updated_at: string; attachments: unknown[] };

const toRecord = (r: Row) => ({ ...r.data, id: r.id, revision: r.revision, createdAt: r.created_at, updatedAt: r.updated_at, attachments: r.attachments ?? [] });

export async function listRecords(tenantId: string, kind: Kind, id?: string | null) {
  const one = id ? uuid(id) : null;
  const rows = await q<Row>(
    tenantId,
    sql`SELECT r.id, r.data, r.revision, r.created_at, r.updated_at,
      COALESCE((SELECT jsonb_agg(jsonb_build_object('id',a.id,'name',a.name,'mime',a.mime,'size',a.size) ORDER BY a.created_at)
        FROM cig_assets a WHERE a.record_id = r.id), '[]'::jsonb) AS attachments
      FROM cig_records r
      WHERE r.kind = ${kind} AND (${one}::uuid IS NULL OR r.id = ${one}::uuid)
      ORDER BY r.updated_at DESC`,
  );
  return rows.map(toRecord);
}

export async function saveRecord(tenantId: string, kind: Kind, body: Record<string, unknown>, author: string, update: boolean) {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { id, revision, attachments, createdAt, updatedAt, ...data } = body ?? {};
  if (JSON.stringify(data).length > 550_000) throw new CigError("Registro muito grande. Reduza o tamanho da foto.");
  const invalid = validateRecord(kind, data);
  if (invalid) throw new CigError(invalid);
  let saved: { id: string }[];
  if (update) {
    const recordId = uuid(id);
    if (!Number.isInteger(revision)) throw new CigError("Reabra o registro antes de editar.", 409);
    saved = await q(
      tenantId,
      sql`UPDATE cig_records SET data = ${JSON.stringify(data)}::jsonb, revision = revision + 1, updated_at = now()
        WHERE id = ${recordId} AND kind = ${kind} AND revision = ${revision as number} RETURNING id`,
    );
    if (!saved.length) throw new CigError("Este registro foi alterado ou excluído. Reabra a versão mais recente antes de salvar.", 409);
  } else {
    saved = await q(
      tenantId,
      sql`INSERT INTO cig_records (tenant_id, kind, data, created_by)
        VALUES (${tenantId}, ${kind}, ${JSON.stringify(data)}::jsonb, ${author}) RETURNING id`,
    );
  }
  return (await listRecords(tenantId, kind, saved[0].id))[0];
}

export async function deleteRecord(tenantId: string, kind: Kind, id: string | null, revision: string | null) {
  const rows = await q(
    tenantId,
    sql`DELETE FROM cig_records WHERE id = ${uuid(id)} AND kind = ${kind} AND revision = ${Number(revision) || 0} RETURNING id`,
  );
  if (!rows.length) throw new CigError("O registro foi alterado ou excluído. Atualize a página.", 409);
}
