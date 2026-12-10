/** Mapa comparativo de cotações: regras puras (sem banco). */
export type Cotacao = {
  fornecedor_id: string; fornecedor: string; valor_total: number; prazo_entrega_dias: number | null; condicao_pagamento: string | null;
  validade: string | null; observacao: string | null; escolhida: boolean;
};

/** Primeiro vencimento em dias a partir da condição de pagamento ("30/60/90", "à vista", "28 dias"): quanto maior, melhor para o caixa. */
export function prazoPagamentoDias(cond: string | null): number | null {
  if (!cond?.trim()) return null;
  const t = cond.toLowerCase();
  if (/vista|antecipad/.test(t)) return 0;
  const n = t.match(/\d{1,3}/g)?.map(Number).filter((x) => x <= 365);
  if (!n?.length) return null;
  return Math.round(n.reduce((a, x) => a + x, 0) / n.length); // prazo médio das parcelas
}

/**
 * Destaca o menor preço, o menor prazo de entrega e o maior prazo de pagamento; diferença de cada cotação para a menor;
 * e se a escolhida precisa de justificativa (não é a mais barata) ou se faltaram cotações para a regra do clube.
 */
export function mapaCotacoes(cs: Cotacao[], minimas: number) {
  const vals = cs.map((c) => c.valor_total);
  const menor = vals.length ? Math.min(...vals) : null;
  const prazos = cs.map((c) => c.prazo_entrega_dias).filter((x): x is number => x !== null);
  const menorPrazo = prazos.length ? Math.min(...prazos) : null;
  const pags = cs.map((c) => prazoPagamentoDias(c.condicao_pagamento)).filter((x): x is number => x !== null);
  const melhorPag = pags.length ? Math.max(...pags) : null;
  const linhas = cs.map((c) => ({
    ...c,
    diferenca: menor === null ? 0 : Math.round((c.valor_total - menor) * 100) / 100,
    diferenca_pct: menor ? Math.round(((c.valor_total - menor) / menor) * 1000) / 10 : 0,
    menor_preco: menor !== null && c.valor_total === menor,
    menor_prazo: menorPrazo !== null && c.prazo_entrega_dias === menorPrazo,
    melhor_pagamento: melhorPag !== null && prazoPagamentoDias(c.condicao_pagamento) === melhorPag,
    prazo_pagamento_dias: prazoPagamentoDias(c.condicao_pagamento),
  }));
  const escolhida = linhas.find((l) => l.escolhida) ?? null;
  return {
    linhas, menor, escolhida,
    acima_do_menor: escolhida && menor !== null ? Math.round((escolhida.valor_total - menor) * 100) / 100 : 0,
    exige_justificativa: !!escolhida && !escolhida.menor_preco,
    faltam: Math.max(0, minimas - cs.length),
  };
}
