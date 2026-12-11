export const LIMITE_FOTO_BYTES = 1.5 * 1024 * 1024;
export const TIPOS_FOTO = ["image/jpeg", "image/png", "image/webp"];

export function urlFotoAtleta(fotoId: number | null | undefined) {
  return fotoId ? `/api/fotos/${fotoId}` : null;
}
