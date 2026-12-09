import Link from "next/link";
import { fmtMetric, metricOf } from "./metrics";
import { POS_GROUPS, isPosGroup } from "./wyscout";

export const DECISION_LABEL = { recomendo: "Recomendo", acompanharia: "Acompanharia", nao_recomendo: "Não recomendo" } as const;
export const LIST_LABEL = { carteira: "Carteira", alvo: "Alvo de mercado", monitorar: "Monitorar" } as const;
export const CONF_LABEL = { alta: "Alta", moderada: "Moderada", baixa: "Baixa" } as const;
export const FOOT_LABEL: Record<string, string> = { direito: "Direito", esquerdo: "Esquerdo", ambos: "Ambidestro" };

export function money(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v) || v <= 0) return "-";
  if (v >= 1_000_000) return `€ ${(v / 1_000_000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mi`;
  if (v >= 1_000) return `€ ${Math.round(v / 1_000).toLocaleString("pt-BR")} mil`;
  return `€ ${Math.round(v)}`;
}
export function contract(d: string | null | undefined): string {
  if (!d) return "-";
  const [y, m] = d.split("-");
  return `${m}/${y}`;
}
export function groupShort(g: string | null): string {
  return isPosGroup(g) ? POS_GROUPS[g].short : "-";
}

/** Faixa do percentil: mesma régua de cor em todo o produto. */
export function tierOf(p: number | null | undefined): "elite" | "alto" | "medio" | "baixo" | "na" {
  if (p === null || p === undefined || !Number.isFinite(p)) return "na";
  if (p >= 85) return "elite";
  if (p >= 65) return "alto";
  if (p >= 35) return "medio";
  return "baixo";
}

export function ScoreBadge({ value }: { value: number | null | undefined }) {
  const t = tierOf(value);
  return <span className={`sc-score sc-${t}`} title="Nota do perfil: média dos percentis das métricas-chave da posição">{value ?? "-"}</span>;
}

export function PctBar({ value, benchmark = "entre atletas da mesma função na liga" }: { value: number | null | undefined; benchmark?: string }) {
  const t = tierOf(value);
  if (t === "na") return <span className="muted small">sem amostra</span>;
  return (
    <span className="sc-pct" title={`Percentil ${value} ${benchmark}`}>
      <span className="sc-pct-track"><span className={`sc-pct-fill sc-${t}`} style={{ width: `${value}%` }} /></span>
      <b className="num">{value}</b>
    </span>
  );
}

export function MetricCell({ k, v }: { k: string; v: number | undefined }) {
  return <span className="num">{fmtMetric(metricOf(k), v)}</span>;
}

export function PlayerLink({ id, name, sub }: { id: string; name: string; sub?: string }) {
  return (
    <Link href={`/scouting/atleta/${id}`} className="sc-player">
      <span className="sc-avatar" aria-hidden>{name.split(" ").map((s) => s[0]).slice(0, 2).join("")}</span>
      <span><b>{name}</b>{sub && <small>{sub}</small>}</span>
    </Link>
  );
}

export function PageHead({ eyebrow, title, sub, children }: { eyebrow: string; title: string; sub?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <header className="sc-head">
      <div>
        <div className="sc-eyebrow">{eyebrow}</div>
        <h1>{title}</h1>
        {sub && <p>{sub}</p>}
      </div>
      {children && <div className="toolbar no-print">{children}</div>}
    </header>
  );
}

/** Radar de percentis (0 a 100). Até 3 séries para comparação. */
export function Radar({ keys, series, size = 320 }: { keys: string[]; series: { label: string; color: string; pct: Record<string, number> }[]; size?: number }) {
  const axes = keys.filter((key) => series.some((s) => Number.isFinite(s.pct[key])));
  if (axes.length < 3) return <p className="small muted">São necessárias três métricas com percentil para desenhar o radar.</p>;
  const c = size / 2;
  const r = size / 2 - 62;
  const ang = (i: number) => -Math.PI / 2 + (i * 2 * Math.PI) / axes.length;
  const pt = (i: number, v: number) => [c + Math.cos(ang(i)) * (r * v) / 100, c + Math.sin(ang(i)) * (r * v) / 100];
  return (
    <svg viewBox={`-70 0 ${size + 140} ${size}`} className="sc-radar" role="img" aria-label="Radar de percentis">
      {[25, 50, 75, 100].map((lv) => (
        <polygon key={lv} points={axes.map((_, i) => pt(i, lv).join(",")).join(" ")} className={lv === 100 ? "sc-radar-outer" : "sc-radar-ring"} />
      ))}
      {axes.map((k, i) => {
        const [x, y] = pt(i, 100);
        const [lx, ly] = pt(i, 122);
        const label = metricOf(k)?.short ?? k;
        return (
          <g key={k}>
            <line x1={c} y1={c} x2={x} y2={y} className="sc-radar-ring" />
            <text x={lx} y={ly} textAnchor={Math.abs(lx - c) < 8 ? "middle" : lx > c ? "start" : "end"} dominantBaseline="middle" className="sc-radar-label">
              {label.length > 22 ? `${label.slice(0, 21)}…` : label}
            </text>
          </g>
        );
      })}
      {series.map((s, index) => (
        <g key={`${s.label}-${index}`}>
          {axes.every((k) => Number.isFinite(s.pct[k])) && <polygon points={axes.map((k, i) => pt(i, s.pct[k]).join(",")).join(" ")} fill={s.color} fillOpacity={series.length > 1 ? 0.14 : 0.22} stroke={s.color} strokeWidth={2} />}
          {axes.map((k, i) => {
            if (!Number.isFinite(s.pct[k])) return null;
            const [x, y] = pt(i, s.pct[k]);
            return <circle key={k} cx={x} cy={y} r={4.2} fill={s.color}><title>{s.label} · {metricOf(k)?.label ?? k} · P{s.pct[k]}</title></circle>;
          })}
        </g>
      ))}
    </svg>
  );
}

export function Empty({ title, children }: { title: string; children?: React.ReactNode }) {
  return <div className="empty"><b style={{ color: "#18181b" }}>{title}</b>{children && <div className="small" style={{ marginTop: 6 }}>{children}</div>}</div>;
}
