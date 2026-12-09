import "server-only";
import { requireTenantUser } from "@/scouting/context";
import { CIG } from "./config";
import type { CigBrand } from "./brand";

/** Contexto das telas de relatório: usuário e marca do clube. */
export async function cigPage(): Promise<{ brand: CigBrand }> {
  const ctx = await requireTenantUser("read");
  return {
    brand: {
      clubName: CIG.clubName,
      clubShort: CIG.clubShort,
      crest: "/brand/crac-escudo-256.png",
      accent: "#0a7bb8",
      accentFg: "#ffffff",
      productLabel: "Scouting",
      benchmarkLabel: CIG.benchmarkLabel,
      squadLabel: CIG.squadTeam,
      userName: ctx.session.user.name,
      canEdit: ctx.role !== "viewer",
    },
  };
}
