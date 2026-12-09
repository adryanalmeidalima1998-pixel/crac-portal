import { z } from "zod";

export const SEASON_PATTERN = "^[0-9]{4}(\\/[0-9]{2,4})?$";
export const scoutingSeason = z.string().trim().regex(new RegExp(SEASON_PATTERN), "Temporada no formato 2026 ou 2025/26");
export const leagueSchema = z.object({
  name: z.string().trim().min(2, "Nome da liga muito curto").max(80),
  country: z.string().trim().min(2, "Informe o país").max(60),
  region: z.string().trim().min(2).max(60),
  kind: z.enum(["liga", "copa", "base"]),
});

export function slugify(s: string) {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
}

export const TENANT_XLSX_MAX = 4 * 1024 * 1024;
