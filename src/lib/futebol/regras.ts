/**
 * Regras puras do Futebol: movimentação do atleta entre equipes (com histórico), idade por categoria e
 * acesso por equipe (a comissão técnica vê só as equipes em que está).
 */
export type TipoEquipe = "profissional" | "base";
export type Equipe = { id: string; codigo: string; nome: string; tipo: TipoEquipe; idade_maxima: number | null };
export type Motivo = "cadastro" | "promocao" | "retorno" | "emprestimo" | "transferencia_interna" | "desligamento";
export const MOTIVOS: Record<Motivo, string> = {
  cadastro: "Cadastro", promocao: "Promoção", retorno: "Retorno", emprestimo: "Empréstimo", transferencia_interna: "Mudança de categoria", desligamento: "Desligamento",
};
export const FUNCOES: Record<string, string> = {
  treinador: "Treinador", auxiliar: "Auxiliar técnico", preparador: "Preparador físico", goleiros: "Treinador de goleiros", analista: "Analista", coordenador: "Coordenador", comissao: "Comissão técnica",
};

/** Idade na data (anos completos). */
export function idadeEm(nascimento: string | null, data: string) {
  if (!nascimento) return null;
  const [a, m, d] = nascimento.split("-").map(Number);
  const [y, mm, dd] = data.split("-").map(Number);
  return y - a - (mm < m || (mm === m && dd < d) ? 1 : 0);
}

/** Categoria de base pela idade do ano da temporada (regra usual das federações: ano de nascimento). */
export const idadeNaTemporada = (nascimento: string | null, temporada: number) => (nascimento ? temporada - Number(nascimento.slice(0, 4)) : null);

/** Motivo e validações da movimentação de uma equipe para outra. */
export function movimentacao(de: Equipe | null, para: Equipe, o: { nascimento: string | null; temporada: number; temporadaAtual?: number | null }) {
  if (de && de.id === para.id && o.temporadaAtual === o.temporada) return { ok: false as const, motivo: "O atleta já está nesta equipe nesta temporada." };
  const idade = idadeNaTemporada(o.nascimento, o.temporada);
  if (para.tipo === "base" && para.idade_maxima && idade != null && idade > para.idade_maxima)
    return { ok: false as const, motivo: `${para.nome}: o atleta completa ${idade} anos em ${o.temporada}, acima da idade da categoria.` };
  let tipo: Motivo = "transferencia_interna";
  if (de?.tipo === "base" && para.tipo === "profissional") tipo = "promocao";
  else if (de?.tipo === "profissional" && para.tipo === "base") tipo = "retorno";
  else if (!de) tipo = "cadastro";
  return { ok: true as const, motivo: null, tipo };
}

/** A comissão vê só as próprias equipes; quem tem "ver todas" vê todas. */
export function equipesVisiveis<T extends { id: string }>(todas: T[], verTodas: boolean, minhas: string[]) {
  return verTodas ? todas : todas.filter((e) => minhas.includes(e.id));
}
