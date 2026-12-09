import { METRIC_GROUPS } from "./metrics";

export function MetricOptions({ withScore = true }: { withScore?: boolean }) {
  return (
    <>
      {withScore && <option value="">Nota do perfil</option>}
      {METRIC_GROUPS.map((g) => (
        <optgroup key={g.id} label={g.label}>
          {g.metrics.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
        </optgroup>
      ))}
    </>
  );
}
