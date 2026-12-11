/**
 * Posições do elenco em caixas do campo (campograma). Adaptado do Athraven Coach (products/coach/campograma.ts,
 * só a lógica pura, sem integração): posição escrita livremente + pé dominante viram uma caixa do campo.
 * No CRAC o pé dominante vem do cadastro do Elenco ("Direito", "Esquerdo", "Ambidestro") e é normalizado aqui.
 */
export const FIELD_SLOTS = [
  { id: "GOL", label: "Goleiros" },
  { id: "LE", label: "Lateral esquerdo" },
  { id: "ZE", label: "Zagueiro esquerdo" },
  { id: "ZD", label: "Zagueiro direito" },
  { id: "LD", label: "Lateral direito" },
  { id: "VOL", label: "Primeiro volante" },
  { id: "ME", label: "Médio esquerdo" },
  { id: "MD", label: "Médio direito" },
  { id: "EE", label: "Extremo esquerdo" },
  { id: "MEIA", label: "Meia ofensivo" },
  { id: "ED", label: "Extremo direito" },
  { id: "CA", label: "Centroavante" },
] as const;

export type FieldSlot = (typeof FIELD_SLOTS)[number]["id"];
export const SLOT_IDS = FIELD_SLOTS.map((s) => s.id) as readonly FieldSlot[];
export const isFieldSlot = (v: unknown): v is FieldSlot => typeof v === "string" && (SLOT_IDS as readonly string[]).includes(v);

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/[.\-_/]/g, " ").replace(/\s+/g, " ").trim();

type Side = "E" | "D" | null;
function sideOf(p: string, foot: string | null | undefined): { side: Side; explicit: boolean } {
  if (/(esquerd|\besq\b|\bcanhot)/.test(p)) return { side: "E", explicit: true };
  if (/(direit|\bdir\b|\bdestr)/.test(p)) return { side: "D", explicit: true };
  if (foot === "esquerdo") return { side: "E", explicit: false };
  if (foot === "direito") return { side: "D", explicit: false };
  return { side: null, explicit: false };
}

/** Tipo de função pela posição escrita livremente ("Lateral Dir.", "LE", "segundo volante", "ponta esq"...). */
export type Role = "GOL" | "LAT" | "ZAG" | "VOL" | "MED" | "MEIA" | "EXT" | "CA" | null;
export function roleOf(raw: string | null | undefined): { role: Role; side: Side; explicit: boolean } {
  if (!raw) return { role: null, side: null, explicit: false };
  const p = norm(raw);
  const abbr: Record<string, [Role, Side]> = {
    gol: ["GOL", null], gk: ["GOL", null], le: ["LAT", "E"], ld: ["LAT", "D"], ae: ["LAT", "E"], ad: ["LAT", "D"],
    ze: ["ZAG", "E"], zd: ["ZAG", "D"], zag: ["ZAG", null], vol: ["VOL", null], me: ["MED", "E"], md: ["MED", "D"],
    mc: ["MED", null], mei: ["MEIA", null], ma: ["MEIA", null], pe: ["EXT", "E"], pd: ["EXT", "D"], ee: ["EXT", "E"], ed: ["EXT", "D"],
    ca: ["CA", null], ata: ["CA", null], cf: ["CA", null], st: ["CA", null],
  };
  if (abbr[p]) return { role: abbr[p][0], side: abbr[p][1], explicit: abbr[p][1] !== null };
  const s = sideOf(p, null);
  if (/(goleir|arqueir)/.test(p)) return { role: "GOL", side: null, explicit: false };
  if (/(lateral|\bala\b)/.test(p)) return { role: "LAT", ...s };
  if (/(zag|defensor|beque|central def)/.test(p)) return { role: "ZAG", ...s };
  if (/(segundo volante|\bmedio\b|meio campo|meio-campo|\bmeio\b|box to box|interior)/.test(p)) return { role: "MED", ...s };
  if (/(volant|primeiro homem|cabeca de area|pivo)/.test(p)) return { role: "VOL", side: null, explicit: false };
  if (/(ponta|extrem|winger)/.test(p)) return { role: "EXT", ...s };
  if (/(centroavant|centro avante|atacante|camisa 9|\b9\b)/.test(p)) return { role: "CA", side: null, explicit: false };
  if (/(meia|armador|enganche|\b10\b)/.test(p)) {
    // "meia esquerda", "meia pela direita": joga aberto, vira médio do lado
    return s.explicit ? { role: "MED", ...s } : { role: "MEIA", side: null, explicit: false };
  }
  return { role: null, side: null, explicit: false };
}

export type SlotInput = { id: string; position: string | null; dominantFoot: string | null; fieldSlot?: string | null };

/**
 * Distribui o elenco nas caixas. Regras:
 * - lugar fixado pelo treinador vale sempre;
 * - lateral e extremo vão para o lado escrito na posição; sem lado, pelo pé (canhoto na esquerda);
 * - zagueiros e médios sem lado escrito: canhotos na esquerda e os demais equilibrando as duas caixas.
 */
export function assignSlots(list: SlotInput[]): Map<string, FieldSlot | null> {
  const out = new Map<string, FieldSlot | null>();
  const pairs: Record<"ZAG" | "MED", { e: FieldSlot; d: FieldSlot; pending: SlotInput[] }> = {
    ZAG: { e: "ZE", d: "ZD", pending: [] },
    MED: { e: "ME", d: "MD", pending: [] },
  };
  for (const a of list) {
    if (isFieldSlot(a.fieldSlot)) { out.set(a.id, a.fieldSlot); continue; }
    const r = roleOf(a.position);
    const side = r.side ?? sideOf("", a.dominantFoot).side;
    switch (r.role) {
      case "GOL": out.set(a.id, "GOL"); break;
      case "VOL": out.set(a.id, "VOL"); break;
      case "MEIA": out.set(a.id, "MEIA"); break;
      case "CA": out.set(a.id, "CA"); break;
      case "LAT": out.set(a.id, side === "E" ? "LE" : "LD"); break;
      case "EXT": out.set(a.id, side === "E" ? "EE" : "ED"); break;
      case "ZAG": case "MED": {
        const pair = pairs[r.role];
        if (r.explicit) out.set(a.id, r.side === "E" ? pair.e : pair.d);
        else if (a.dominantFoot === "esquerdo") out.set(a.id, pair.e);
        else pair.pending.push(a);
        break;
      }
      default: out.set(a.id, null);
    }
  }
  for (const pair of Object.values(pairs)) {
    const count = (slot: FieldSlot) => [...out.values()].filter((v) => v === slot).length;
    for (const a of pair.pending) out.set(a.id, count(pair.e) < count(pair.d) ? pair.e : pair.d);
  }
  return out;
}

/** Pé dominante do cadastro do CRAC ("Esquerdo", "canhoto"...) no formato esperado acima. */
export const pe = (v: string | null | undefined) => {
  const s = norm(v ?? "");
  return /(esq|canhot)/.test(s) ? "esquerdo" : /(dir|destr)/.test(s) ? "direito" : null;
};
