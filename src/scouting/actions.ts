"use server";
import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, withTenant } from "@/scouting/db/client";
import { scoutPlayers, scoutReports, scoutWatch } from "@/scouting/db/schema";
import type { FormState } from "@/scouting/ds/form";
import { scoutContext } from "./queries";

const optText = (max: number) => z.string().trim().max(max, `Texto com mais de ${max} caracteres`).transform((v) => v || null);

/** O atleta precisa existir na base: evita carteira com chaves inventadas. */
async function basePlayer(tenantId: string, playerId: string) {
  return withTenant(db(), tenantId, async (tx) =>
    (await tx.select({ key: scoutPlayers.playerKey, name: scoutPlayers.name, team: scoutPlayers.team, posGroup: scoutPlayers.posGroup }).from(scoutPlayers).where(eq(scoutPlayers.id, playerId)).limit(1))[0] ?? null,
  );
}

const watchSchema = z.object({
  playerId: z.string().uuid(),
  list: z.enum(["carteira", "alvo", "monitorar"]),
  notes: optText(4000),
});

export async function saveWatch(_prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await scoutContext("write");
  const parsed = watchSchema.safeParse({ playerId: formData.get("playerId"), list: formData.get("list"), notes: formData.get("notes") ?? "" });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const d = parsed.data;
  const p = await basePlayer(ctx.tenant.id, d.playerId);
  if (!p) return { error: "Atleta não encontrado na base." };
  await withTenant(db(), ctx.tenant.id, (tx) =>
    tx.insert(scoutWatch)
      .values({ tenantId: ctx.tenant.id, playerKey: p.key, name: p.name, team: p.team, posGroup: p.posGroup, list: d.list, notes: d.notes, createdBy: ctx.session.user.id })
      .onConflictDoUpdate({ target: [scoutWatch.tenantId, scoutWatch.playerKey], set: { list: d.list, notes: d.notes, team: p.team, updatedAt: new Date() } }),
  );
  revalidatePath("/scouting/carteira");
  revalidatePath(`/scouting/atleta/${d.playerId}`);
  return { success: "Salvo na sua lista." };
}

export async function removeWatch(formData: FormData): Promise<void> {
  const ctx = await scoutContext("write");
  const id = z.string().uuid().parse(formData.get("watchId"));
  await withTenant(db(), ctx.tenant.id, (tx) => tx.delete(scoutWatch).where(and(eq(scoutWatch.id, id), eq(scoutWatch.tenantId, ctx.tenant.id))));
  revalidatePath("/scouting/carteira");
  revalidatePath("/", "layout");
}

const reportSchema = z.object({
  playerId: z.string().uuid(),
  decision: z.enum(["recomendo", "acompanharia", "nao_recomendo"], { message: "Escolha a decisão" }),
  levelNow: optText(120),
  projection: optText(120),
  ceiling: optText(120),
  confidence: z.enum(["alta", "moderada", "baixa"]),
  profile: optText(6000),
  qualities: optText(6000),
  attention: optText(6000),
  fit: optText(6000),
  videoCheck: optText(4000),
});

export async function saveReport(_prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await scoutContext("write");
  const parsed = reportSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { playerId, ...d } = parsed.data;
  const p = await basePlayer(ctx.tenant.id, playerId);
  if (!p) return { error: "Atleta não encontrado na base." };
  const [row] = await withTenant(db(), ctx.tenant.id, (tx) =>
    tx.insert(scoutReports).values({ ...d, tenantId: ctx.tenant.id, playerKey: p.key, playerName: p.name, createdBy: ctx.session.user.id }).returning({ id: scoutReports.id }),
  );
  revalidatePath("/scouting/pareceres");
  return { success: "Parecer salvo.", redirectTo: `/scouting/pareceres/${row.id}` };
}

export async function deleteReport(formData: FormData): Promise<void> {
  const ctx = await scoutContext("write");
  const id = z.string().uuid().parse(formData.get("reportId"));
  await withTenant(db(), ctx.tenant.id, (tx) => tx.delete(scoutReports).where(and(eq(scoutReports.id, id), eq(scoutReports.tenantId, ctx.tenant.id))));
  revalidatePath("/scouting/pareceres");
}
