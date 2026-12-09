import geometry from "./world-countries.json";

// Country boundaries and label points from Natural Earth, 1:110m Admin 0 Countries.
export const WORLD_COUNTRIES = geometry;
const geographyByCode = new Map(WORLD_COUNTRIES.map((country) => [country.code, country]));
export const WORLD_SIZE = { width: 1000, height: 520 };

export type LeagueMapEntry = {
  id: string;
  name: string;
  country: string;
  region: string;
  kind: string;
  slug?: string;
  seasons: { season: string; rows: number; privateBase: boolean; updated: string }[];
};

export const normalizeLeagueName = (value: string) => value.normalize("NFD").replace(/\p{M}/gu, "").trim().toLowerCase();
const countryCodes = new Map<string, string>();
const labels = ["pt-BR", "en", "es", "fr"].map((locale) => new Intl.DisplayNames(locale, { type: "region" }));
for (const country of WORLD_COUNTRIES) {
  countryCodes.set(normalizeLeagueName(country.name), country.code);
  countryCodes.set(normalizeLeagueName(country.code), country.code);
  if (!/^[A-Z]{2}$/.test(country.code)) continue;
  for (const label of labels) {
    const name = label.of(country.code);
    if (name) countryCodes.set(normalizeLeagueName(name), country.code);
  }
}
for (const [name, code] of Object.entries({
  inglaterra: "GB", england: "GB", escocia: "GB", scotland: "GB", "pais de gales": "GB",
  wales: "GB", "irlanda do norte": "GB", "northern ireland": "GB", eua: "US", usa: "US",
  holanda: "NL", "republica tcheca": "CZ", chequia: "CZ", "coreia do sul": "KR",
})) countryCodes.set(name, code);

export function countryKey(name: string) {
  return countryCodes.get(normalizeLeagueName(name)) ?? `extra:${normalizeLeagueName(name) || "sem-pais"}`;
}

type LeagueCountry = {
  key: string;
  name: string;
  region: string;
  competitions: { entry: LeagueMapEntry; selected: LeagueMapEntry["seasons"][number] | undefined }[];
  loaded: number;
  records: number;
};

export function leagueSlice(entries: LeagueMapEntry[], season: string) {
  const groups = new Map<string, LeagueCountry>();
  for (const entry of entries) {
    const key = countryKey(entry.country);
    const selected = season ? entry.seasons.find((item) => item.season === season) : entry.seasons[0];
    if (!selected && entry.slug) continue;
    const group: LeagueCountry = groups.get(key) ?? {
      key, name: geographyByCode.get(key)?.name ?? (entry.country || "País não informado"),
      region: entry.region, competitions: [], loaded: 0, records: 0,
    };
    group.competitions.push({ entry, selected });
    if (selected) {
      group.loaded++;
      group.records += selected.rows;
    }
    groups.set(key, group);
  }

  return [...groups.values()].sort((a, b) => b.loaded - a.loaded || a.name.localeCompare(b.name, "pt-BR"));
}
