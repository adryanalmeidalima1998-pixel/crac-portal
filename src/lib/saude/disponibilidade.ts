/**
 * Disponibilidade esportiva a partir dos casos abertos no DM. É o que a comissão vê: a situação e a previsão
 * de retorno, nunca diagnóstico, parte do corpo, conduta ou evolução.
 */
export type Situacao = "indisponivel" | "restrito" | "disponivel";
export const SITUACOES: Record<Situacao, string> = { indisponivel: "Indisponível", restrito: "Treina com restrição", disponivel: "Disponível" };
const PESO: Record<Situacao, number> = { indisponivel: 2, restrito: 1, disponivel: 0 };

/**
 * Situação de um caso. Se o DM fixou a disponibilidade, vale ela. Senão:
 * em Tratamento, fica indisponível até a fase de Transição ou Retorno progressivo (aí treina com restrição);
 * em Recovery, treina com restrição; em Manutenção (trabalho preventivo), disponível.
 */
export function situacaoDoCaso(c: { status: string | null; estagio: string | null; disponibilidade: string | null }): Situacao {
  if (c.disponibilidade === "indisponivel" || c.disponibilidade === "restrito" || c.disponibilidade === "disponivel") return c.disponibilidade;
  const status = (c.status ?? "Tratamento").trim();
  if (status === "Manutenção") return "disponivel";
  if (status === "Recovery") return "restrito";
  return c.estagio === "Transição" || c.estagio === "Retorno Progressivo" ? "restrito" : "indisponivel";
}

/** Com mais de um caso aberto, vale o mais restritivo; a previsão é a mais distante entre os casos que restringem. */
export function situacaoDoAtleta(casos: { status: string | null; estagio: string | null; disponibilidade: string | null; previsao_retorno: string | null }[]) {
  let s: Situacao = "disponivel";
  let previsao: string | null = null;
  for (const c of casos) {
    const x = situacaoDoCaso(c);
    if (PESO[x] > PESO[s]) s = x;
    if (x !== "disponivel" && c.previsao_retorno && (!previsao || c.previsao_retorno > previsao)) previsao = c.previsao_retorno;
  }
  return { situacao: s, previsao_retorno: s === "disponivel" ? null : previsao };
}
