import { deleteRecord, kindOf, listRecords, saveRecord } from "@/cig/rel/records-store";
import { fail, json, requireCig } from "@/cig/rel/server";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ kind: string }> };

export async function GET(request: Request, { params }: Ctx) {
  try {
    const ctx = await requireCig(request);
    const kind = kindOf((await params).kind);
    return json({ records: await listRecords(ctx.tenant.id, kind, new URL(request.url).searchParams.get("id")) });
  } catch (e) {
    return fail(e);
  }
}

async function save(request: Request, { params }: Ctx, update: boolean) {
  try {
    const ctx = await requireCig(request, true);
    const kind = kindOf((await params).kind);
    const record = await saveRecord(ctx.tenant.id, kind, await request.json(), ctx.session.user.email ?? ctx.session.user.name, update);
    return json({ record }, update ? 200 : 201);
  } catch (e) {
    return fail(e);
  }
}

export const POST = (request: Request, ctx: Ctx) => save(request, ctx, false);
export const PATCH = (request: Request, ctx: Ctx) => save(request, ctx, true);

export async function DELETE(request: Request, { params }: Ctx) {
  try {
    const ctx = await requireCig(request, true);
    const kind = kindOf((await params).kind);
    const query = new URL(request.url).searchParams;
    await deleteRecord(ctx.tenant.id, kind, query.get("id"), query.get("revision"));
    return json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}
