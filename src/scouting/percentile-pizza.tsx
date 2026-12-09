import { metricOf } from "./metrics";

const COLORS = ["#15748a", "#1a826d", "#8556aa", "#8b6029", "#3970ae"];

export function PercentilePizza({ keys, pct }: { keys: string[]; pct: Record<string, number> }) {
  if (!keys.some((k) => Number.isFinite(pct[k]))) return <p className="small muted">Sem percentis para este recorte.</p>;
  const center = 140;
  const radius = 106;
  const angle = Math.PI * 2 / keys.length;
  const point = (a: number, r: number) => `${center + r * Math.cos(a)},${center + r * Math.sin(a)}`;
  return (
    <svg viewBox="0 0 280 280" className="sc-radar" role="img" aria-label="Gráfico radial de percentis. Os valores estão na tabela de métricas.">
      {[25, 50, 75, 100].map((mark) => <circle key={mark} cx={center} cy={center} r={radius * mark / 100} className="sc-radar-ring" />)}
      {keys.map((key, i) => {
        const start = i * angle - Math.PI / 2 + .02;
        const end = start + angle - .04;
        const mid = (start + end) / 2;
        const value = pct[key];
        const r = radius * value / 100;
        const label = metricOf(key);
        return (
          <g key={key}>
            {r > 0 && <path d={`M${center},${center} L${point(start, r)} A${r},${r} 0 ${end - start > Math.PI ? 1 : 0},1 ${point(end, r)} Z`}
              fill={COLORS[i % COLORS.length]} opacity=".83"><title>{label?.label ?? key} · P{value}</title></path>}
            <text x={center + (radius + 13) * Math.cos(mid)} y={center + (radius + 13) * Math.sin(mid)} textAnchor="middle" dominantBaseline="central" className="sc-radar-label">
              {Number.isFinite(value) ? `P${value}` : "–"}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
