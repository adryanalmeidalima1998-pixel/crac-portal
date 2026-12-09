import "server-only";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { db, withTenant } from "@/scouting/db/client";
import { scoutCollections, scoutCollectionPlayers } from "@/scouting/db/schema";
import type { CollectionKind } from "./collections";

export async function listCollections(tenantId: string, kind: CollectionKind) {
  return withTenant(db(), tenantId, (tx) =>
    tx.select({
      ...{ id: scoutCollections.id, name: scoutCollections.name, notes: scoutCollections.notes, formation: scoutCollections.formation, updatedAt: scoutCollections.updatedAt },
      athleteCount: sql<number>`(select count(*)::int from scout_collection_players where collection_id = ${scoutCollections.id})`,
    }).from(scoutCollections).where(and(eq(scoutCollections.tenantId, tenantId), eq(scoutCollections.kind, kind)))
      .orderBy(desc(scoutCollections.updatedAt), asc(scoutCollections.name)),
  );
}

export async function getCollection(tenantId: string, kind: CollectionKind, id: string) {
  return withTenant(db(), tenantId, async (tx) => {
    const [collection] = await tx.select().from(scoutCollections).where(and(
      eq(scoutCollections.tenantId, tenantId), eq(scoutCollections.kind, kind), eq(scoutCollections.id, id),
    ));
    if (!collection) return null;
    const players = await tx.select().from(scoutCollectionPlayers).where(and(
      eq(scoutCollectionPlayers.tenantId, tenantId), eq(scoutCollectionPlayers.collectionId, id),
    )).orderBy(asc(scoutCollectionPlayers.priority), asc(scoutCollectionPlayers.createdAt));
    return { collection, players };
  });
}
