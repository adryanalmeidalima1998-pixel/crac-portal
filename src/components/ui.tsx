import Link from "next/link";
import { PERIODOS, type PeriodoId } from "@/lib/periodo";
import { data } from "@/lib/format";

export function PageHead({ titulo, kicker, children }: { titulo: string; kicker?: string; children?: React.ReactNode }) {
  return (
    <div className="page-head">
      <div>
        <h1>{titulo}</h1>
        {kicker && <p className="page-kicker">{kicker}</p>}
      </div>
      {children && <div className="toolbar no-print">{children}</div>}
    </div>
  );
}

export function Kpi({ label, valor, foot, cor }: { label: string; valor: React.ReactNode; foot?: React.ReactNode; cor?: string }) {
  return (
    <div className="card kpi" style={cor ? ({ "--kpi-color": cor } as React.CSSProperties) : undefined}>
      <span className="kpi-label">{label}</span>
      <span className="kpi-value">{valor}</span>
      {foot && <span className="kpi-foot">{foot}</span>}
    </div>
  );
}

type Extra = Record<string, string | undefined>;
const qs = (o: Extra) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(o)) if (v) p.set(k, v);
  const s = p.toString();
  return s ? `?${s}` : "";
};

/** Filtro de período (atalhos e datas) e, se pedido, de centro de custo. */
export function FiltroPeriodo({
  base, periodo, de, ate, centro, centros, extra = {}, temporada,
}: {
  base: string; periodo: PeriodoId; de: string; ate: string; centro?: string | null;
  centros?: { id: string; nome: string }[]; extra?: Extra; temporada?: number;
}) {
  const filtros = temporada ? { ...extra, temporada: String(temporada) } : extra;
  const atalhos = temporada ? [{ id: "ano", nome: "Temporada inteira" }] : PERIODOS;
  return (
    <div className="card no-print" style={{ marginBottom: 14, padding: 12 }}>
      <div className="toolbar" style={{ justifyContent: "space-between" }}>
        <div className="toolbar">
          {atalhos.map((p) => (
            <Link key={p.id} className="chip" aria-current={periodo === p.id ? "true" : undefined} href={`${base}${qs({ ...filtros, periodo: p.id, centro: centro ?? undefined })}`}>
              {p.nome}
            </Link>
          ))}
        </div>
        <form className="toolbar" action={base}>
          {Object.entries(filtros).map(([k, v]) => v && <input key={k} type="hidden" name={k} value={v} />)}
          <label style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>De <input type="date" name="de" min={temporada ? `${temporada}-01-01` : undefined} max={temporada ? `${temporada}-12-31` : undefined} defaultValue={de} required /></label>
          <label style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>até <input type="date" name="ate" min={temporada ? `${temporada}-01-01` : undefined} max={temporada ? `${temporada}-12-31` : undefined} defaultValue={ate} required /></label>
          {centros && centros.length > 0 && (
            <select name="centro" defaultValue={centro ?? ""} aria-label="Centro de custo">
              <option value="">Todos os centros de custo</option>
              {centros.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </select>
          )}
          <button className="btn btn-dark btn-sm">Aplicar</button>
        </form>
      </div>
      <p className="muted small" style={{ marginTop: 8 }}>Período: {data(de)} a {data(ate)}</p>
    </div>
  );
}

export function Vazio({ titulo, children }: { titulo: string; children?: React.ReactNode }) {
  return (
    <div className="empty">
      <strong>{titulo}</strong>
      {children}
    </div>
  );
}

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const uuidOuNull = (v?: string) => (v && UUID.test(v) ? v : null);
