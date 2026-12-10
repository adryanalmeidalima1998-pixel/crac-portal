/**
 * Regras puras dos títulos financeiros (contas a pagar e a receber): parcelas,
 * saldo e situação. Sem banco, para servir às telas, ao servidor e aos testes.
 * Valores são tratados em centavos inteiros para não acumular erro de arredondamento.
 */
export type TipoTitulo = "pagar" | "receber";
export type SituacaoTitulo = "aberto" | "vencido" | "parcial" | "quitado" | "cancelado";

export const SITUACOES: { id: SituacaoTitulo; nome: string }[] = [
  { id: "aberto", nome: "Em aberto" },
  { id: "vencido", nome: "Vencido" },
  { id: "parcial", nome: "Pago parcialmente" },
  { id: "quitado", nome: "Quitado" },
  { id: "cancelado", nome: "Cancelado" },
];

export const centavos = (v: number) => Math.round(v * 100);
export const reais = (c: number) => c / 100;

const DATA = /^(\d{4})-(\d{2})-(\d{2})$/;
const pad = (n: number) => String(n).padStart(2, "0");

/** Soma meses a uma data AAAA-MM-DD mantendo o dia (31/01 + 1 mês = 28 ou 29/02). */
export function somarMeses(iso: string, meses: number): string {
  const m = DATA.exec(iso);
  if (!m) throw new Error("Data inválida.");
  const [a, mes, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const total = a * 12 + (mes - 1) + meses;
  const na = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  const fim = new Date(Date.UTC(na, nm, 0)).getUTCDate();
  return `${na}-${pad(nm)}-${pad(Math.min(d, fim))}`;
}

/**
 * Divide o total em parcelas mensais. A diferença de centavos vai para a primeira parcela,
 * e a soma das parcelas é sempre exatamente o total.
 */
export function gerarParcelas(total: number, quantidade: number, primeiroVencimento: string) {
  if (!Number.isInteger(quantidade) || quantidade < 1 || quantidade > 360) throw new Error("Quantidade de parcelas inválida.");
  const t = centavos(total);
  if (t <= 0) throw new Error("O valor precisa ser maior que zero.");
  if (t < quantidade) throw new Error("Valor pequeno demais para essa quantidade de parcelas.");
  const base = Math.floor(t / quantidade);
  const resto = t - base * quantidade;
  return Array.from({ length: quantidade }, (_, i) => ({
    numero: i + 1,
    vencimento: somarMeses(primeiroVencimento, i),
    valor: reais(base + (i === 0 ? resto : 0)),
  }));
}

/** Confere parcelas informadas à mão: datas válidas e soma igual ao total. */
export function validarParcelas(total: number, parcelas: { vencimento: string; valor: number }[]) {
  if (!parcelas.length) return "Informe ao menos uma parcela.";
  if (parcelas.some((p) => !DATA.test(p.vencimento))) return "Toda parcela precisa de vencimento.";
  if (parcelas.some((p) => !(centavos(p.valor) > 0))) return "Toda parcela precisa de valor maior que zero.";
  const soma = parcelas.reduce((a, p) => a + centavos(p.valor), 0);
  if (soma !== centavos(total)) return `A soma das parcelas (${reais(soma).toFixed(2)}) é diferente do valor total (${total.toFixed(2)}).`;
  return null;
}

export type ParcelaSaldo = { valor: number; baixado: number; vencimento: string };

/** Saldo em aberto da parcela (nunca negativo). */
export const saldoParcela = (p: { valor: number; baixado: number }) => reais(Math.max(0, centavos(p.valor) - centavos(p.baixado)));

/** Situação de uma parcela na data de hoje (no fuso do clube). */
export function situacaoParcela(p: ParcelaSaldo, hoje: string): { situacao: Exclude<SituacaoTitulo, "cancelado">; vencida: boolean } {
  const pago = centavos(p.baixado);
  const total = centavos(p.valor);
  if (pago >= total) return { situacao: "quitado", vencida: false };
  const vencida = p.vencimento < hoje;
  if (pago > 0) return { situacao: "parcial", vencida };
  return { situacao: vencida ? "vencido" : "aberto", vencida };
}

/**
 * Situação do título: cancelado; quitado (todas as parcelas pagas); pago parcialmente
 * (algo já baixado); vencido (alguma parcela vencida sem pagamento); em aberto.
 * "vencida" indica atraso mesmo quando já houve pagamento parcial.
 */
export function situacaoTitulo(parcelas: ParcelaSaldo[], hoje: string, cancelado = false): { situacao: SituacaoTitulo; vencida: boolean } {
  if (cancelado) return { situacao: "cancelado", vencida: false };
  const s = parcelas.map((p) => situacaoParcela(p, hoje));
  const vencida = s.some((x) => x.vencida);
  if (s.length && s.every((x) => x.situacao === "quitado")) return { situacao: "quitado", vencida: false };
  if (parcelas.some((p) => centavos(p.baixado) > 0)) return { situacao: "parcial", vencida };
  return { situacao: vencida ? "vencido" : "aberto", vencida };
}

/** Confere o valor de uma baixa contra o saldo da parcela. */
export function validarBaixa(parcela: { valor: number; baixado: number }, valor: number) {
  const v = centavos(valor);
  if (!(v > 0)) return "O valor da baixa precisa ser maior que zero.";
  const saldo = centavos(parcela.valor) - centavos(parcela.baixado);
  if (saldo <= 0) return "Esta parcela já está quitada.";
  if (v > saldo) return `O valor passa do saldo da parcela (${reais(saldo).toFixed(2)}).`;
  return null;
}

/** Valor que entra ou sai do caixa numa baixa: principal + juros + multa - desconto. */
export const valorCaixa = (b: { valor: number; juros?: number; multa?: number; desconto?: number }) =>
  reais(centavos(b.valor) + centavos(b.juros ?? 0) + centavos(b.multa ?? 0) - centavos(b.desconto ?? 0));

/** Competência sempre no primeiro dia do mês (AAAA-MM-01). Aceita AAAA-MM ou data completa. */
export function competenciaDe(v: string): string | null {
  const m = /^(\d{4})-(\d{2})(?:-\d{2})?$/.exec(v.trim());
  if (!m || Number(m[2]) < 1 || Number(m[2]) > 12) return null;
  return `${m[1]}-${m[2]}-01`;
}
