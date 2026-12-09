import { METRIC_GROUPS, POSITION_PROFILE, fmtMetric } from "./metrics";
import { isPosGroup } from "./wyscout";
import { Radar } from "./ui";

export const COMPARISON_COLORS = ["var(--accent)", "#8156ad", "#2f784a"];

type ComparedPlayer = {
  id: string; datasetId: string; posGroup: string | null; name: string;
  pct: Record<string, number>; metrics: Record<string, number>;
};

export function ComparisonMetrics({ players, profileOnly = false, showRadar = true, metricGroup }: { players: ComparedPlayer[]; profileOnly?: boolean; showRadar?: boolean; metricGroup?: string }) {
  const group = players[0]?.posGroup;
  const sameFunction = isPosGroup(group) && players.every((p) => p.posGroup === group);
  const sameBenchmark = sameFunction && players.every((p) => p.datasetId === players[0]?.datasetId);
  const profile = sameFunction && isPosGroup(group) ? POSITION_PROFILE[group].radar : [];
  const shared = profile.filter((k) => players.every((p) => Number.isFinite(p.pct[k])));
  const showProfile = profileOnly && profile.length > 0;
  const hasMetrics = players.some((p) => Object.keys(p.metrics).length > 0);
  return (
    <>
      <p className="small muted">
        {sameBenchmark ? "Os atletas usam a mesma referência de competição, temporada e função."
          : sameFunction ? "Cada percentil usa a competição e temporada de origem. Compare o perfil relativo dentro de cada mercado."
            : "A seleção inclui funções diferentes. A tabela mostra os valores de origem e os percentis da função de cada atleta."}
      </p>
      {showRadar && shared.length >= 3 && (
        <div className="sc-radar-wrap">
          <Radar size={380} keys={shared} series={players.map((p, i) => ({ label: p.name, color: COMPARISON_COLORS[i], pct: p.pct }))} />
          <div className="sc-legend">{players.map((p, i) => <span key={p.id}><i style={{ background: COMPARISON_COLORS[i] }} />{p.name}</span>)}</div>
        </div>
      )}
      {showRadar && sameFunction && shared.length < 3 && <p className="small muted">Sem três métricas de perfil com percentil para todos os selecionados.</p>}
      {hasMetrics ? <div className="table-wrap">
        <table className="sc-compare-table">
          <thead><tr><th>Métrica</th>{players.map((p, i) => <th key={p.id} className="num" style={{ color: COMPARISON_COLORS[i] }}>{p.name}</th>)}{sameBenchmark && <th className="num">Diferença</th>}</tr></thead>
          <tbody>
            {METRIC_GROUPS.filter(g => !metricGroup || g.id === metricGroup).map((g) => {
              const metrics = g.metrics.filter((m) => (!showProfile || profile.includes(m.key)) && players.some((p) => Number.isFinite(p.metrics[m.key])));
              if (!metrics.length || (g.id === "goleiros" && !players.some((p) => p.posGroup === "GK"))) return null;
              return [
                <tr key={g.id} className="sc-group-row"><td colSpan={players.length + (sameBenchmark ? 2 : 1)}>{g.label}</td></tr>,
                ...metrics.map((m) => {
                  const values = players.map((p) => p.pct[m.key]);
                  const comparable = sameBenchmark && players.length > 1 && values.every(Number.isFinite);
                  const best = comparable ? Math.max(...values) : null;
                  const spread = best === null ? null : best - Math.min(...values);
                  return (
                    <tr key={m.key}>
                      <td>{m.label}</td>
                      {players.map((p, i) => (
                        <td key={p.id} className={spread && values[i] === best ? "num sc-best" : "num"}>
                          {fmtMetric(m, p.metrics[m.key])} <small className="muted">{Number.isFinite(values[i]) ? `P${values[i]}` : ""}</small>
                        </td>
                      ))}
                      {sameBenchmark && <td className="num">{spread === null ? "–" : `${spread} p.p.`}</td>}
                    </tr>
                  );
                }),
              ];
            })}
          </tbody>
        </table>
      </div> : <p className="small muted">Sem métricas importadas para esta seleção.</p>}
    </>
  );
}
