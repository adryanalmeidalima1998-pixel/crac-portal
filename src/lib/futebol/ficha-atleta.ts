export function idAtletaValido(id: unknown): id is number {
  return typeof id === "number" && Number.isInteger(id) && id > 0 && id <= 2147483647;
}

export const hrefFichaAtleta = (id: number) => `/futebol/atletas/${id}`;
