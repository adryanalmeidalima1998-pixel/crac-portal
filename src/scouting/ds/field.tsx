import type { BoardData } from "./field-types";
import { fieldBox } from "./field-types";

/** Desenha o campo em metros. Em "half"/"third" mostra a parte do ataque (lado direito/topo). */
export function FieldSvg({ field }: { field: BoardData["field"] }) {
  const { w, h } = fieldBox(field);
  const grass = field.style === "grass";
  const line = field.style === "print" ? "#111" : grass ? "rgba(255,255,255,0.9)" : "#9ca3af";
  const bg = field.style === "print" ? "#fff" : grass ? "#2f8f4e" : "#eef2f3";
  const sw = 0.25;
  const L = field.length;
  const W = field.width;
  // Monta as marcas no sistema "campo horizontal completo" e recorta/rotaciona com transform.
  const offset = field.type === "half" ? L / 2 : field.type === "third" ? (2 * L) / 3 : 0;
  const stripes = grass ? Array.from({ length: 12 }, (_, i) => i) : [];
  const transform = field.orientation === "h" ? `translate(${-offset},0)` : `translate(${W},${-offset}) rotate(90 0 0)`;
  // Na vertical o eixo x do campo vira y: girar 90° e reposicionar.
  const vTransform = `translate(${W} 0) rotate(90) translate(${-offset} 0)`;

  return (
    <g>
      <rect x={0} y={0} width={w} height={h} fill={bg} />
      <g transform={field.orientation === "h" ? transform : vTransform}>
        {stripes.map((i) => (i % 2 === 0 ? <rect key={i} x={(L / 12) * i} y={0} width={L / 12} height={W} fill="rgba(255,255,255,0.06)" /> : null))}
        {field.type !== "blank" && (
          <g fill="none" stroke={line} strokeWidth={sw}>
            <rect x={0} y={0} width={L} height={W} />
            <line x1={L / 2} y1={0} x2={L / 2} y2={W} />
            <circle cx={L / 2} cy={W / 2} r={9.15} />
            <circle cx={L / 2} cy={W / 2} r={0.3} fill={line} />
            {[0, 1].map((side) => {
              const x0 = side === 0 ? 0 : L;
              const dir = side === 0 ? 1 : -1;
              return (
                <g key={side}>
                  <rect x={side === 0 ? 0 : L - 16.5} y={W / 2 - 20.16} width={16.5} height={40.32} />
                  <rect x={side === 0 ? 0 : L - 5.5} y={W / 2 - 9.16} width={5.5} height={18.32} />
                  <circle cx={x0 + dir * 11} cy={W / 2} r={0.3} fill={line} />
                  <path d={`M ${x0 + dir * 16.5} ${W / 2 - 7.3} A 9.15 9.15 0 0 ${side === 0 ? 1 : 0} ${x0 + dir * 16.5} ${W / 2 + 7.3}`} />
                  <rect x={side === 0 ? -2 : L} y={W / 2 - 3.66} width={2} height={7.32} />
                </g>
              );
            })}
          </g>
        )}
      </g>
    </g>
  );
}
