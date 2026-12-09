/**
 * Ambientes de clube: antes de entrar no sistema o usuário escolhe a temporada
 * (tela com o escudo do clube), e a marca da temporada vale em todo o ambiente,
 * inclusive no cabeçalho dos relatórios em PDF.
 *
 * "crac" é o ambiente do CRAC (Catalão).
 */
export const CLUB_SEASON_SLUGS: ReadonlySet<string> = new Set(["crac"]);

export const usesClubSeasons = (slug: string) => CLUB_SEASON_SLUGS.has(slug);
