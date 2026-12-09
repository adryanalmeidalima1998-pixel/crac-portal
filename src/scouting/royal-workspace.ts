/**
 * Ambientes de scouting com o pacote completo da Royal: navegação com dois
 * ambientes (profissional e Base Radar), acervo do Base Radar, mapa de clubes
 * e pipeline de observação.
 *
 * "adryan" é o ambiente de uso pessoal do Adryan, clonado da Royal.
 * "crac" é o ambiente do CRAC (Catalão), clonado da Royal com a marca do clube.
 */
export const ROYAL_WORKSPACE_SLUGS: ReadonlySet<string> = new Set(["royal", "adryan", "crac"]);

export const hasRoyalWorkspace = (slug: string) => ROYAL_WORKSPACE_SLUGS.has(slug);

/** Complemento usado nos textos ("Acompanhar na Royal"); fora da Royal o texto fica neutro. */
export const watchPlace = (slug: string) => (slug === "royal" ? "na Royal" : "na observação");
