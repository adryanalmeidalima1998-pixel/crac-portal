import { CigError, fail, json, noStore, q, requireCig, sql, uuid } from "@/cig/rel/server";

export const dynamic = "force-dynamic";
const LIMIT = 3 * 1024 * 1024;

/** Anexa um PDF a um relatório (até 12 por relatório, 3 MB cada). */
export async function POST(request: Request) {
  try {
    const ctx = await requireCig(request, true);
    const form = await request.formData();
    const recordId = uuid(form.get("recordId"));
    const file = form.get("file");
    if (!(file instanceof File) || !file.size) throw new CigError("Selecione um PDF.");
    if (file.size > LIMIT) throw new CigError("O PDF pode ter até 3 MB.");
    const bytes = Buffer.from(await file.arrayBuffer());
    if (bytes.subarray(0, 5).toString() !== "%PDF-") throw new CigError("O arquivo precisa ser um PDF válido.");
    const name = String(file.name || "relatorio.pdf").replace(/[\r\n/\\]/g, "_").slice(0, 180);
    const parent = await q(ctx.tenant.id, sql`SELECT id FROM cig_records WHERE id = ${recordId} AND kind = 'reports'`);
    if (!parent.length) throw new CigError("Salve o relatório antes de anexar.", 404);
    const inserted = await q<{ id: string }>(
      ctx.tenant.id,
      sql`INSERT INTO cig_assets (tenant_id, record_id, name, mime, size, bytes)
        SELECT ${ctx.tenant.id}, ${recordId}, ${name}, 'application/pdf', ${file.size}, decode(${bytes.toString("base64")}, 'base64')
        WHERE (SELECT count(*) FROM cig_assets WHERE record_id = ${recordId}) < 12 RETURNING id`,
    );
    if (!inserted.length) throw new CigError("Cada relatório pode ter até 12 anexos.");
    return json({ asset: { id: inserted[0].id, name, mime: "application/pdf", size: file.size } }, 201);
  } catch (e) {
    return fail(e);
  }
}

export async function GET(request: Request) {
  try {
    const ctx = await requireCig(request);
    const query = new URL(request.url).searchParams;
    const rows = await q<{ name: string; mime: string; b64: string }>(
      ctx.tenant.id,
      sql`SELECT name, mime, encode(bytes, 'base64') AS b64 FROM cig_assets WHERE id = ${uuid(query.get("id"))}`,
    );
    const row = rows[0];
    if (!row) throw new CigError("Anexo não encontrado.", 404);
    return new Response(Buffer.from(row.b64, "base64"), {
      headers: {
        ...noStore,
        "Content-Type": "application/pdf",
        "Content-Disposition": `${query.get("download") ? "attachment" : "inline"}; filename="relatorio.pdf"; filename*=UTF-8''${encodeURIComponent(row.name)}`,
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (e) {
    return fail(e);
  }
}

export async function DELETE(request: Request) {
  try {
    const ctx = await requireCig(request, true);
    await q(ctx.tenant.id, sql`DELETE FROM cig_assets WHERE id = ${uuid(new URL(request.url).searchParams.get("id"))}`);
    return json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}
