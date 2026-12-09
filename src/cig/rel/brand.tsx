"use client";
import { createContext, useContext } from "react";
import "@/gfc/reset.css";
import "@/gfc/gfc.css";

/** Marca do ambiente para as telas e PDFs trazidos do CIG. */
export type CigBrand = {
  clubName: string;
  clubShort: string;
  /** Caminho do escudo (mesmo host) ou null. */
  crest: string | null;
  /** Cor principal em hexadecimal (#RRGGBB). */
  accent: string;
  accentFg: string;
  productLabel: string;
  benchmarkLabel: string;
  squadLabel: string;
  userName: string;
  canEdit: boolean;
};

const BrandContext = createContext<CigBrand | null>(null);

export function CigShell({ brand, children }: { brand: CigBrand; children: React.ReactNode }) {
  return (
    <BrandContext.Provider value={brand}>
      <div
        className="gfc cig-scope"
        style={{
          ["--cig-accent" as string]: brand.accent,
          ["--cig-accent-dark" as string]: shade(brand.accent, 0.25),
          ["--cig-accent-fg" as string]: brand.accentFg,
          ["--cig-line" as string]: tint(brand.accent, 0.84),
          ["--cig-soft" as string]: tint(brand.accent, 0.95),
          ["--cig-ink" as string]: "#1e293b",
          ["--cig-muted" as string]: "#64748b",
          ["--cig-faint" as string]: "#94a3b8",
        }}
      >
        {children}
      </div>
    </BrandContext.Provider>
  );
}

export function useBrand(): CigBrand {
  const b = useContext(BrandContext);
  if (!b) throw new Error("CigShell ausente");
  return b;
}

/** Cor do clube em RGB, para o jsPDF. */
export function hexToRgb(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex.trim());
  if (!m) return [30, 58, 95];
  return [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)];
}

/** Clareia a cor misturando com branco (0 = igual, 1 = branco). */
export function tint(hex: string, amount: number): string {
  const [r, g, b] = hexToRgb(hex);
  const mix = (c: number) => Math.round(c + (255 - c) * amount).toString(16).padStart(2, "0");
  return `#${mix(r)}${mix(g)}${mix(b)}`;
}

/** Escurece a cor (0 = igual, 1 = preto). */
export function shade(hex: string, amount: number): string {
  const [r, g, b] = hexToRgb(hex);
  const mix = (c: number) => Math.round(c * (1 - amount)).toString(16).padStart(2, "0");
  return `#${mix(r)}${mix(g)}${mix(b)}`;
}
