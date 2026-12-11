import "server-only";
import { query } from "../db";

type RegistroFoto = { id: number; canonical_name: string; filename: string | null; updated_at: Date };

export function fotoDaGaleria(r: RegistroFoto) {
  return {
    id: r.id,
    canonical_name: r.canonical_name,
    filename: r.filename || "",
    url: `/api/fotos/${r.id}?v=${new Date(r.updated_at).getTime()}`,
    source: "db",
  };
}

export async function listarFotos() {
  const rows = await query<RegistroFoto>("SELECT id, canonical_name, filename, updated_at FROM player_photos ORDER BY created_at DESC, id DESC");
  return rows.map(fotoDaGaleria);
}
