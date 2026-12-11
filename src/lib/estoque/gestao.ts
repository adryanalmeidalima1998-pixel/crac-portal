/**
 * Regras puras da Etapa 13: custo médio, inventário, reposição pelo mínimo e kits por atleta. Sem banco.
 * Quantidades em milésimos (mil) para não acumular erro de ponto flutuante.
 */
import { mil } from "./regras";

export type PoliticaCusto = "medio" | "referencia";
export const POLITICAS: Record<PoliticaCusto, string> = { medio: "Custo médio ponderado", referencia: "Custo de referência do cadastro" };

/** Entradas que formam o custo médio: compra recebida, saldo inicial e entrada avulsa com custo informado. */
export const ORIGENS_CUSTO = ["recebimento_compra", "saldo_inicial", "avulso"] as const;
export const formaCusto = (origem: string, custo: number | null | undefined) => (ORIGENS_CUSTO as readonly string[]).includes(origem) && custo !== null && custo !== undefined;

const r4 = (v: number) => Math.round(v * 10000) / 10000;

/**
 * Novo custo médio após uma entrada elegível. Saldo zero ou negativo antes da entrada: o custo passa a ser o da entrada
 * (não carrega custo de um saldo que não existe).
 */
export function custoAposEntrada(saldoAntes: number, custoAntes: number | null, qtd: number, custoEntrada: number) {
  if (!(mil(qtd) > 0)) return custoAntes;
  if (mil(saldoAntes) <= 0 || custoAntes === null) return r4(custoEntrada);
  return r4((saldoAntes * custoAntes + qtd * custoEntrada) / (saldoAntes + qtd));
}

/** Estorno de uma entrada elegível: tira a quantidade e o valor dela do médio. Se zerar o saldo, mantém o custo anterior. */
export function custoAposEstorno(saldoAntes: number, custoAntes: number | null, qtd: number, custoEntrada: number) {
  if (custoAntes === null) return null;
  const resto = saldoAntes - qtd;
  if (mil(resto) <= 0) return custoAntes;
  const v = (saldoAntes * custoAntes - qtd * custoEntrada) / resto;
  return v >= 0 ? r4(v) : custoAntes;
}

export const custoVigente = (politica: PoliticaCusto, item: { custo_medio: number | null; custo_referencia: number | null }) =>
  politica === "medio" ? (item.custo_medio ?? item.custo_referencia) : (item.custo_referencia ?? item.custo_medio);

// ---------------------------------------------------------------- inventário

export type LinhaContagem = { saldo_sistema: number; quantidade_contada: number | null; custo_unitario: number | null; justificativa: string | null };
/** Diferença de cada linha (contado - sistema na abertura) e o valor dela pelo custo da abertura. */
export function diferenca(l: LinhaContagem) {
  if (l.quantidade_contada === null) return { qtd: null as number | null, valor: null as number | null };
  const q = (mil(l.quantidade_contada) - mil(l.saldo_sistema)) / 1000;
  return { qtd: q, valor: l.custo_unitario === null ? null : Math.round(q * l.custo_unitario * 100) / 100 };
}
/** Contagem pronta para enviar: tudo contado e toda diferença justificada. */
export function conferirContagem(linhas: (LinhaContagem & { rotulo: string })[]) {
  if (!linhas.length) return "O inventário não tem itens.";
  const falta = linhas.filter((l) => l.quantidade_contada === null);
  if (falta.length) return `Falta contar ${falta.length} item(ns), por exemplo ${falta[0].rotulo}.`;
  const semJust = linhas.find((l) => diferenca(l).qtd !== 0 && (l.justificativa ?? "").trim().length < 3);
  if (semJust) return `${semJust.rotulo}: explique a diferença encontrada.`;
  return null;
}

// ---------------------------------------------------------------- reposição

/**
 * Sugestão de compra quando o disponível (somados os locais) está abaixo do mínimo. Repõe até o máximo do cadastro,
 * ou até o dobro do mínimo se o máximo não foi definido, descontando o que já está pedido e ainda não chegou.
 */
export function sugestaoReposicao(i: { disponivel: number; estoque_minimo: number; estoque_maximo: number | null; em_pedido: number }) {
  if (!(mil(i.estoque_minimo) > 0) || mil(i.disponivel) >= mil(i.estoque_minimo)) return 0;
  const alvo = i.estoque_maximo !== null && mil(i.estoque_maximo) > mil(i.estoque_minimo) ? i.estoque_maximo : i.estoque_minimo * 2;
  return Math.max(0, (mil(alvo) - mil(i.disponivel) - mil(i.em_pedido)) / 1000);
}

// ---------------------------------------------------------------- kits

export const USOS = { consumo: "Consumo (não volta)", emprestimo: "Empréstimo (deve voltar)" } as const;
export const CONDICOES = { boa: "Em bom estado (volta ao estoque)", avariada: "Avariada (não volta)", perdida: "Perdida" } as const;
export type Condicao = keyof typeof CONDICOES;

/** Quanto ainda está com o atleta num item de empréstimo. Consumo nunca fica pendente. */
export function pendenteDevolucao(uso: "consumo" | "emprestimo", entregue: number, devolvido: number) {
  if (uso === "consumo") return 0;
  return Math.max(0, (mil(entregue) - mil(devolvido)) / 1000);
}
export function conferirDevolucao(uso: "consumo" | "emprestimo", entregue: number, devolvido: number, agora: number) {
  if (uso === "consumo") return "Item de consumo não tem devolução: se voltou sem uso, registre uma entrada de devolução no estoque.";
  if (!(mil(agora) > 0)) return "Quantidade precisa ser maior que zero.";
  const p = pendenteDevolucao(uso, entregue, devolvido);
  if (mil(agora) > mil(p)) return `Só há ${p.toLocaleString("pt-BR")} pendente(s) de devolução.`;
  return null;
}
