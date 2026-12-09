"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, withTenant } from "@/scouting/db/client";
import { scoutCollectionPlayers, scoutCollections, scoutPlayers } from "@/scouting/db/schema";
import type { FormState } from "@/scouting/ds/form";
import { collectionPath, SHADOW_FORMATIONS, SHADOW_SLOTS } from "./collections";
import { scoutContext } from "./queries";

const uuid = z.string().uuid();
const settings = z.object({
  id: uuid.optional(),
  kind: z.enum(["lista", "shadow"]),
  name: z.string().trim().min(2, "Informe o nome.").max(100),
  notes: z.string().trim().max(2000).default(""),
  returnPlayer: uuid.optional(),
  formation: z.enum(SHADOW_FORMATIONS).optional(),
});

export async function saveCollection(_prev: FormState, fd: FormData): Promise<FormState> {
  const ctx = await scoutContext("write");
  const input = settings.safeParse(Object.fromEntries(fd));
  if (!input.success) return { error: input.error.issues[0].message };
  const { kind, name, notes, id } = input.data;
  const formation = kind === "shadow" ? input.data.formation ?? "4-3-3" : null;
  const result = await withTenant(db(), ctx.tenant.id, async (tx) => {
    if (!id) {
      const [row] = await tx.insert(scoutCollections).values({ tenantId: ctx.tenant.id, kind, name, notes, formation, createdBy: ctx.session.user.id })
        .returning({ id: scoutCollections.id });
      return { id: row.id };
    }
    // A formação é definida na criação. Evita deslocar jogadores ao editar o nome.
    const [row] = await tx.update(scoutCollections).set({ name, notes, updatedAt: new Date() })
      .where(and(eq(scoutCollections.id, id), eq(scoutCollections.kind, kind))).returning({ id: scoutCollections.id });
    return row ?? null;
  });
  if (!result) return { error: "Registro indisponível." };
  revalidatePath("/", "layout");
  return { redirectTo: `${collectionPath(kind)}?id=${result.id}${input.data.returnPlayer ? `&atleta=${input.data.returnPlayer}#adicionar` : ""}` };
}

const selection = z.object({
  collectionId: uuid, playerId: uuid.optional(), entryId: uuid.optional(),
  slot: z.string().max(12).optional(),
  priority: z.coerce.number().int().min(1).max(99).default(1),
  notes: z.string().trim().max(1500).default(""),
});

export async function saveCollectionPlayer(_prev: FormState, fd: FormData): Promise<FormState> {
  const ctx = await scoutContext("write");
  const input = selection.safeParse(Object.fromEntries(fd));
  if (!input.success) return { error: "Confira o atleta, posição e prioridade." };
  const d = input.data;
  const result = await withTenant(db(), ctx.tenant.id, async (tx) => {
    const [collection] = await tx.select().from(scoutCollections).where(eq(scoutCollections.id, d.collectionId)).for("update");
    if (!collection) return { error: "Lista ou time indisponível." };
    const slot = collection.formation ? d.slot : null;
    if (collection.formation && (!slot || !SHADOW_SLOTS[collection.formation].some((s) => s.id === slot))) {
      return { error: "Escolha uma posição válida para a formação." };
    }
    const fields = { slot, priority: d.priority, notes: d.notes };
    if (d.entryId) {
      const [row] = await tx.update(scoutCollectionPlayers).set(fields).where(and(
        eq(scoutCollectionPlayers.id, d.entryId), eq(scoutCollectionPlayers.collectionId, collection.id),
      )).returning({ id: scoutCollectionPlayers.id });
      if (!row) return { error: "Atleta não encontrado nesta lista." };
    } else {
      if (!d.playerId) return { error: "Selecione um atleta da base." };
      const [player] = await tx.select({ playerKey: scoutPlayers.playerKey, name: scoutPlayers.name, team: scoutPlayers.team, positions: scoutPlayers.positions })
        .from(scoutPlayers).where(eq(scoutPlayers.id, d.playerId));
      if (!player) return { error: "Atleta indisponível na base." };
      const [row] = await tx.insert(scoutCollectionPlayers).values({ ...player, ...fields, tenantId: ctx.tenant.id, collectionId: collection.id })
        .onConflictDoNothing({ target: [scoutCollectionPlayers.collectionId, scoutCollectionPlayers.playerKey] }).returning({ id: scoutCollectionPlayers.id });
      if (!row) return { error: "Este atleta já está aqui. Edite a opção na lista de atletas salvos." };
    }
    await tx.update(scoutCollections).set({ updatedAt: new Date() }).where(eq(scoutCollections.id, collection.id));
    return { success: "Atleta salvo." };
  });
  revalidatePath("/", "layout");
  return result;
}

export async function removeCollectionPlayer(_prev: FormState, fd: FormData): Promise<FormState> {
  const ctx = await scoutContext("write");
  const ids = z.object({ entryId: uuid, collectionId: uuid }).safeParse(Object.fromEntries(fd));
  if (!ids.success) return { error: "Atleta inválido." };
  await withTenant(db(), ctx.tenant.id, async (tx) => {
    const [collection] = await tx.select({ id: scoutCollections.id }).from(scoutCollections).where(eq(scoutCollections.id, ids.data.collectionId)).for("update");
    if (!collection) return;
    const [removed] = await tx.delete(scoutCollectionPlayers).where(and(eq(scoutCollectionPlayers.id, ids.data.entryId), eq(scoutCollectionPlayers.collectionId, collection.id)))
      .returning({ id: scoutCollectionPlayers.id });
    if (removed) await tx.update(scoutCollections).set({ updatedAt: new Date() }).where(eq(scoutCollections.id, collection.id));
  });
  revalidatePath("/", "layout");
  return { success: "Atleta removido." };
}

export async function deleteCollection(_prev: FormState, fd: FormData): Promise<FormState> {
  const ctx = await scoutContext("write");
  const ids = z.object({ id: uuid, kind: z.enum(["lista", "shadow"]), confirm: z.literal("yes") }).safeParse(Object.fromEntries(fd));
  if (!ids.success) return { error: "Confirme a exclusão." };
  await withTenant(db(), ctx.tenant.id, (tx) => tx.delete(scoutCollections).where(and(eq(scoutCollections.id, ids.data.id), eq(scoutCollections.kind, ids.data.kind))));
  revalidatePath("/", "layout");
  return { redirectTo: collectionPath(ids.data.kind) };
}
