export const SHADOW_FORMATIONS = ["4-3-3", "4-2-3-1", "4-4-2"] as const;
export type ShadowFormation = (typeof SHADOW_FORMATIONS)[number];
export type CollectionKind = "lista" | "shadow";

type Slot = { id: string; name: string; x: number; y: number };
const slot = (id: string, name: string, x: number, y: number): Slot => ({ id, name, x, y });

const DEFENCE = [
  slot("LE", "Lateral esquerdo", 13, 72), slot("ZAG-E", "Zagueiro esquerdo", 37, 75),
  slot("ZAG-D", "Zagueiro direito", 63, 75), slot("LD", "Lateral direito", 87, 72),
  slot("GOL", "Goleiro", 50, 91),
];

// Ataque para cima, esquerda e direita sempre na perspectiva de quem joga.
export const SHADOW_SLOTS: Record<ShadowFormation, Slot[]> = {
  "4-3-3": [
    slot("PE", "Ponta esquerdo", 13, 18), slot("CA", "Centroavante", 50, 11), slot("PD", "Ponta direito", 87, 18),
    slot("MC-E", "Meio-campista pela esquerda", 28, 39), slot("MC-D", "Meio-campista pela direita", 72, 39),
    slot("VOL", "Volante", 50, 55), ...DEFENCE,
  ],
  "4-2-3-1": [
    slot("CA", "Centroavante", 50, 10), slot("PE", "Ponta esquerdo", 13, 32), slot("MEI", "Meia central", 50, 32),
    slot("PD", "Ponta direito", 87, 32), slot("VOL-E", "Volante pela esquerda", 34, 53),
    slot("VOL-D", "Volante pela direita", 66, 53), ...DEFENCE,
  ],
  "4-4-2": [
    slot("ATA-E", "Atacante pela esquerda", 33, 13), slot("ATA-D", "Atacante pela direita", 67, 13),
    slot("ME-E", "Meia esquerdo", 13, 44), slot("MC-E", "Meio-campista pela esquerda", 37, 47),
    slot("MC-D", "Meio-campista pela direita", 63, 47), slot("ME-D", "Meia direito", 87, 44), ...DEFENCE,
  ],
};

export const collectionPath = (kind: CollectionKind) => kind === "shadow" ? "/scouting/times-shadow" : "/scouting/listas-preferenciais";
