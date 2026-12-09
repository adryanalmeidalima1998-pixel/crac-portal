const moedaFmt = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const compactoFmt = new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 });
const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const MESES_LONGOS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

export const moeda = (v: number) => moedaFmt.format(v || 0);
export const compacto = (v: number) => `R$ ${compactoFmt.format(v || 0)}`;
export const pct = (v: number) => `${(v * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;

/** "2026-03-05" -> "05/03/2026" (sem fuso: a data é só a data). */
export const data = (iso: string | null | undefined) => {
  if (!iso) return "";
  const [a, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${a}`;
};
/** "2026-03" -> "mar/26" */
export const mesCurto = (ym: string) => {
  const [a, m] = ym.split("-");
  return `${MESES[Number(m) - 1]}/${a.slice(2)}`;
};
export const mesLongo = (ym: string) => {
  const [a, m] = ym.split("-");
  return `${MESES_LONGOS[Number(m) - 1]} de ${a}`;
};
