export const PROFILE_VIEWS = [
  { id: "estilos", label: "Estilos da posição" },
  { id: "caracteristicas", label: "Comparar características" },
  { id: "idades", label: "Faixas de idade" },
  { id: "mapa", label: "Mapa de pontos" },
] as const;
export type ProfileView = (typeof PROFILE_VIEWS)[number]["id"];

export const PROFILE_COLORS = ["#316987", "#a9651a", "#337753", "#7757a1", "#a14660"];

export const AGE_BANDS = [
  { label: "Até 20", color: "#225972", max: 20 },
  { label: "21 a 23", color: "#4a816b", max: 23 },
  { label: "24 a 28", color: "#865aa4", max: 28 },
  { label: "29 ou mais", color: "#a9651a", max: Infinity },
  { label: "Sem idade", color: "#737880", max: null },
] as const;

type ProfilePoint = { cluster: number | null; age: number | null; pct: Record<string, number> };
type ProfileCluster = { index: number; label: string; traits: string[] };

export function summarizeStyles<T extends ProfilePoint>(points: T[], clusters: ProfileCluster[], keys: string[]) {
  const grouped = new Map<number, T[]>();
  for (const p of points) {
    if (p.cluster === null) continue;
    const bucket = grouped.get(p.cluster) ?? [];
    bucket.push(p);
    grouped.set(p.cluster, bucket);
  }
  return clusters.flatMap((cluster, index) => {
    const rows = grouped.get(cluster.index);
    if (!rows?.length) return [];
    const ages = AGE_BANDS.map(() => 0);
    for (const p of rows) {
      const age = p.age;
      const band = age !== null && Number.isFinite(age) && age > 0
        ? AGE_BANDS.findIndex((b) => b.max !== null && age <= b.max)
        : AGE_BANDS.length - 1;
      ages[band]++;
    }
    const medians = keys.map((key) => {
      const values = rows.map((p) => p.pct[key]).filter(Number.isFinite).sort((a, b) => a - b);
      if (values.length < 3) return null;
      return Math.round((values[Math.floor((values.length - 1) / 2)] + values[Math.floor(values.length / 2)]) / 2);
    });
    return [{ ...cluster, color: PROFILE_COLORS[index % PROFILE_COLORS.length], rows, ages, medians }];
  }).sort((a, b) => b.rows.length - a.rows.length);
}
