// Modelo da prancheta: tudo em metros, para independer do tamanho da tela.
export type FieldType = "full" | "half" | "third" | "blank";
export type FieldStyle = "grass" | "flat" | "print";

export type Pt = { x: number; y: number };

export type ItemKind =
  | "player" | "ball" | "cone" | "pole" | "minigoal" | "goal" | "mannequin" | "ladder" | "hurdle"
  | "disc" | "ring" | "flag" | "pgoal"
  | "arrow" | "line" | "rect" | "ellipse" | "polygon" | "text" | "free";

export type ArrowStyle = "pass" | "run" | "dribble";

export type Item = {
  id: string;
  kind: ItemKind;
  x: number;
  y: number;
  rot?: number;
  color?: string;
  stroke?: number;
  opacity?: number;
  locked?: boolean;
  // jogador
  team?: "home" | "away" | "gk" | "neutral";
  label?: string;
  number?: number | null;
  athleteId?: string | null;
  showAs?: "circle" | "shirt";
  // desenhos
  points?: Pt[];
  w?: number;
  h?: number;
  arrow?: ArrowStyle;
  dashed?: boolean;
  fill?: boolean;
  /** zona hachurada (listras diagonais) */
  hatch?: boolean;
  text?: string;
  size?: number;
};

export type Frame = { items: Item[]; durationMs: number; caption?: string };

export type BoardData = {
  version: 1;
  field: { type: FieldType; orientation: "h" | "v"; style: FieldStyle; length: number; width: number };
  frames: Frame[];
};

export function emptyBoard(): BoardData {
  return { version: 1, field: { type: "full", orientation: "h", style: "grass", length: 105, width: 68 }, frames: [{ items: [], durationMs: 1500 }] };
}

/** Garante estrutura mínima ao abrir um JSON salvo (dados antigos ou incompletos). */
export function normalizeBoard(raw: unknown): BoardData {
  const base = emptyBoard();
  if (!raw || typeof raw !== "object") return base;
  const r = raw as Partial<BoardData>;
  const frames = Array.isArray(r.frames) && r.frames.length ? r.frames.map((f) => ({ items: Array.isArray(f.items) ? f.items : [], durationMs: f.durationMs || 1500, caption: f.caption })) : base.frames;
  return { version: 1, field: { ...base.field, ...(r.field ?? {}) }, frames };
}

/** Dimensões visíveis do campo conforme o recorte escolhido. */
export function fieldBox(field: BoardData["field"]): { w: number; h: number } {
  const len = field.type === "half" ? field.length / 2 : field.type === "third" ? field.length / 3 : field.length;
  const w = field.orientation === "h" ? len : field.width;
  const h = field.orientation === "h" ? field.width : len;
  return { w, h };
}

/** Interpola posições entre dois quadros (itens com o mesmo id). t de 0 a 1. */
export function interpolateFrames(a: Frame, b: Frame, t: number): Item[] {
  const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  const byId = new Map(b.items.map((i) => [i.id, i]));
  return a.items.map((ia) => {
    const ib = byId.get(ia.id);
    if (!ib) return ia;
    return { ...ia, x: ia.x + (ib.x - ia.x) * ease, y: ia.y + (ib.y - ia.y) * ease, rot: (ia.rot ?? 0) + ((ib.rot ?? 0) - (ia.rot ?? 0)) * ease };
  });
}

export function totalDurationMs(data: BoardData): number {
  return data.frames.slice(0, -1).reduce((s, f) => s + f.durationMs, 0);
}
