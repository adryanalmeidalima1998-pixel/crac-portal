/** Períodos rápidos do portal. As datas são calculadas no fuso de Brasília. */
export const PERIODOS = [
  { id: "mes", nome: "Este mês" },
  { id: "trimestre", nome: "Últimos 3 meses" },
  { id: "ano", nome: "Este ano" },
  { id: "12m", nome: "Últimos 12 meses" },
  { id: "tudo", nome: "Tudo" },
] as const;
export type PeriodoId = (typeof PERIODOS)[number]["id"] | "personalizado";

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (a: number, m: number, d: number) => `${a}-${pad(m)}-${pad(d)}`;
const fimMes = (a: number, m: number) => new Date(Date.UTC(a, m, 0)).getUTCDate();

export function hojeBR(): { a: number; m: number; d: number; iso: string } {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const [a, m, d] = p.split("-").map(Number);
  return { a, m, d, iso: p };
}

const DATA = /^\d{4}-\d{2}-\d{2}$/;

export function resolverPeriodo(sp: { periodo?: string; de?: string; ate?: string }, tudo?: { de: string | null; ate: string | null }) {
  const h = hojeBR();
  if (sp.de && sp.ate && DATA.test(sp.de) && DATA.test(sp.ate) && sp.de <= sp.ate) {
    return { id: "personalizado" as PeriodoId, de: sp.de, ate: sp.ate };
  }
  const id = (PERIODOS.some((p) => p.id === sp.periodo) ? sp.periodo : "ano") as PeriodoId;
  const voltar = (meses: number) => {
    const t = h.a * 12 + (h.m - 1) - meses;
    return iso(Math.floor(t / 12), (t % 12) + 1, 1);
  };
  switch (id) {
    case "mes":
      return { id, de: iso(h.a, h.m, 1), ate: iso(h.a, h.m, fimMes(h.a, h.m)) };
    case "trimestre":
      return { id, de: voltar(2), ate: iso(h.a, h.m, fimMes(h.a, h.m)) };
    case "12m":
      return { id, de: voltar(11), ate: iso(h.a, h.m, fimMes(h.a, h.m)) };
    case "tudo":
      return { id, de: tudo?.de ?? iso(h.a, 1, 1), ate: tudo?.ate && tudo.ate > h.iso ? tudo.ate : iso(h.a, 12, 31) };
    default:
      return { id: "ano" as PeriodoId, de: iso(h.a, 1, 1), ate: iso(h.a, 12, 31) };
  }
}
