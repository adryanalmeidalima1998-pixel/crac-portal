"use server";

import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import readXlsxFile from "read-excel-file/node";
import { z } from "zod";
import type { FormState } from "@/scouting/ds/form";
import { db, withTenant } from "@/scouting/db/client";
import type { Tx } from "@/scouting/db/core";
import { auditoria, scoutLeagues } from "@/scouting/db/schema";
import { leagueSchema, scoutingSeason, slugify, TENANT_XLSX_MAX } from "./import-fields";
import { storeDataset } from "./import-store";
import { parseScoutingWorkbook } from "./import-workbook";
import { scoutContext } from "./queries";

const baseSchema = z.object({ season: scoutingSeason, mode: z.enum(["replace", "append"]) });
const uploadSchema = z.discriminatedUnion("type", [
  baseSchema.extend({ type: z.literal("league"), leagueId: z.string().uuid("Escolha a competição") }),
  baseSchema.extend({ type: z.literal("youth"), country: leagueSchema.shape.country, region: leagueSchema.shape.region }),
]);

type League = Pick<typeof scoutLeagues.$inferInsert, "name" | "country" | "region" | "kind" | "sortOrder">;

async function privateLeague(tx: Tx, tenantId: string, source: League, identity: string) {
  const suffix = createHash("sha256").update(JSON.stringify([tenantId, identity])).digest("hex").slice(0, 20);
  const slug = `${slugify(source.name).slice(0, 40) || "competicao"}-${suffix}`;
  await tx.insert(scoutLeagues).values({ ...source, slug, tenantId }).onConflictDoNothing({ target: scoutLeagues.slug });
  const [league] = await tx.select({ id: scoutLeagues.id }).from(scoutLeagues).where(eq(scoutLeagues.slug, slug));
  return league.id;
}

const leagueIdentity = (name: string, country: string, kind: League["kind"]) => JSON.stringify([slugify(name), slugify(country), kind]);

export async function createCompetition(_prev: FormState, fd: FormData): Promise<FormState> {
  const { tenant } = await scoutContext("manage");
  const parsed = leagueSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const d = parsed.data;
  if (!slugify(d.name)) return { error: "Informe um nome de competição válido." };
  await withTenant(db(), tenant.id, (tx) => privateLeague(tx, tenant.id, { ...d, sortOrder: 1000 }, leagueIdentity(d.name, d.country, d.kind)));
  revalidatePath("/", "layout");
  return { success: `${d.name} disponível para importação.` };
}

export async function uploadTenantScouting(_prev: FormState, fd: FormData): Promise<FormState> {
  const { tenant, session } = await scoutContext("manage");
  const parsed = uploadSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const d = parsed.data;
  if (d.mode === "replace" && fd.get("confirmReplace") !== "yes") return { error: "Confirme a substituição antes de importar." };
  const file = fd.get("file");
  if (!(file instanceof File) || !file.size || !/\.xlsx$/i.test(file.name)) return { error: "Selecione uma planilha .xlsx." };
  if (file.size > TENANT_XLSX_MAX) return { error: "O limite é 4 MB por envio. Divida a planilha e use Somar à base." };

  let workbook: Awaited<ReturnType<typeof readXlsxFile>>;
  try {
    workbook = await readXlsxFile(Buffer.from(await file.arrayBuffer()));
  } catch {
    return { error: "Não consegui ler o arquivo. Confira se é uma planilha .xlsx válida." };
  }
  if (d.type === "league" && workbook.filter((tab) => tab.data.length > 1).length > 1) {
    return { error: "Use uma aba por competição neste formulário. Para um arquivo Sub-20 com várias abas, use Importar jovens." };
  }
  const leagueTabs = d.type === "league" ? workbook.filter((tab) => tab.data.length > 1) : workbook;
  const input = parseScoutingWorkbook(leagueTabs, d.type === "youth", new Date().getFullYear());
  if ("error" in input) return { error: input.error };
  const tabs = input.tabs;
  const identities = tabs.map((tab) => slugify(tab.name));
  if (d.type === "youth" && (tabs.some((tab, i) => tab.name.trim().length < 2 || !identities[i]) || new Set(identities).size !== identities.length)) {
    return { error: "Use nomes válidos e diferentes para cada aba de competição." };
  }

  const result = await withTenant(db(), tenant.id, async (tx) => {
    const filename = file.name.slice(0, 120);
    if (d.type === "league") {
      const [league] = await tx.select().from(scoutLeagues).where(eq(scoutLeagues.id, d.leagueId));
      if (!league) return { error: "Competição não encontrada." } as const;
      const { name, country, region, kind, sortOrder } = league;
      const leagueId = league.tenantId === tenant.id
        ? league.id
        : await privateLeague(tx, tenant.id, { name, country, region, kind, sortOrder }, leagueIdentity(name, country, kind));
      await storeDataset(tx, leagueId, d.season, d.mode, filename, tabs[0].players);
    } else {
      // Ordem estável mantém a aquisição dos bloqueios igual entre arquivos concorrentes.
      const ordered = [...tabs].sort((a, b) => slugify(a.name).localeCompare(slugify(b.name)));
      for (const tab of ordered) {
        const leagueId = await privateLeague(tx, tenant.id, {
          name: tab.name, country: d.country, region: d.region, kind: "base", sortOrder: 1000,
        }, leagueIdentity(tab.name, d.country, "base"));
        await storeDataset(tx, leagueId, d.season, d.mode, filename, tab.players);
      }
    }
    const players = tabs.reduce((sum, tab) => sum + tab.players.length, 0);
    const skipped = tabs.reduce((sum, tab) => sum + tab.skipped, 0);
    await tx.insert(auditoria).values({
      usuarioId: session.user.id, acao: "scouting.importar", alvo: filename,
      detalhes: { type: d.type, season: d.season, file: filename, players, mode: d.mode, competitions: tabs.length },
    });
    return { players, skipped } as const;
  });
  if ("error" in result) return { error: result.error };
  revalidatePath("/", "layout");
  return { success: `${result.players} registros importados em ${tabs.length} competição(ões) de ${d.season}.${result.skipped ? ` ${result.skipped} linhas sem atleta, clube ou minutos válidos foram ignoradas.` : ""}` };
}
