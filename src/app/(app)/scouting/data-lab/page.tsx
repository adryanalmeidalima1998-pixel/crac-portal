import { Acervo } from "@/components/acervo";
import Link from "next/link";
import { datasetPlayers, listDatasets, scoutContext } from "@/scouting/queries";
import { fmtMetric, metricOf, POSITION_PROFILE } from "@/scouting/metrics";
import { MetricOptions } from "@/scouting/metric-options";
import { attemptsOk, metricDistribution, percentile } from "@/scouting/stats";
import { POS_GROUPS, POS_GROUP_KEYS, isPosGroup } from "@/scouting/wyscout";
import { Empty, PageHead, PctBar, PlayerLink } from "@/scouting/ui";

export default async function DataLabPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await scoutContext();
  const sp = await searchParams;
  const value = (key: string) => typeof sp[key] === "string" ? sp[key] : undefined;
  const datasets = await listDatasets(ctx.tenant.id);
  const selected = datasets.find((d) => d.id === value("liga")) ?? datasets[0];
  const all = selected ? await datasetPlayers(ctx.tenant.id, selected.id) : [];
  const chosen = value("grupo");
  const group = isPosGroup(chosen) ? chosen : POS_GROUP_KEYS.find((g) => all.some((p) => p.posGroup === g)) ?? "ST";
  const defaults = POSITION_PROFILE[group].radar;
  const xMetric = metricOf(value("x") ?? "") ?? metricOf(defaults[0])!;
  const yMetric = metricOf(value("y") ?? "") ?? metricOf(defaults[1])!;
  const minRaw = value("minutos");
  const min = minRaw && Number(minRaw) >= 0 && Number.isFinite(Number(minRaw)) ? Number(minRaw) : selected?.minMinutes ?? 0;
  const ageMax = Number(value("idade_max")) || null;
  const pool = all.filter((p) => p.posGroup === group && p.minutes >= min);
  const values = (m: typeof xMetric) => pool.filter((p) => Number.isFinite(p.metrics[m.key]) && attemptsOk(m, p.metrics)).map((p) => p.metrics[m.key]);
  const xPool = values(xMetric);
  const yPool = values(yMetric);
  const xStats = metricDistribution(xPool);
  const yStats = metricDistribution(yPool);
  const points = pool.filter((p) =>
    Number.isFinite(p.metrics[xMetric.key]) && Number.isFinite(p.metrics[yMetric.key])
    && attemptsOk(xMetric, p.metrics) && attemptsOk(yMetric, p.metrics)
    && (ageMax === null || (p.age !== null && p.age <= ageMax)),
  );
  const ordered = [...points].sort((a, b) => (xMetric.higherIsBetter ? b.metrics[xMetric.key] - a.metrics[xMetric.key] : a.metrics[xMetric.key] - b.metrics[xMetric.key]) || b.minutes - a.minutes);
  const fractions = [0, .25, .5, .75, 1];
  return (
    <>
      <PageHead eyebrow="Base de dados" title="Data Lab" sub="Cruze duas métricas e confira a distribuição dos atletas da mesma função na competição." />
      {!selected ? <Empty title="Nenhuma competição carregada"><Link href="/scouting/ligas">Ver ligas</Link></Empty> : <>
        <form method="get" action="/scouting/data-lab" className="sc-filters">
          <label>Competição<select name="liga" defaultValue={selected.id}>{datasets.map((d) => <option key={d.id} value={d.id}>{d.name} · {d.season}</option>)}</select></label>
          <label>Função<select name="grupo" defaultValue={group}>{POS_GROUP_KEYS.map((g) => <option key={g} value={g}>{POS_GROUPS[g].label}</option>)}</select></label>
          <label>Eixo X<select name="x" defaultValue={xMetric.key}><MetricOptions withScore={false} /></select></label>
          <label>Eixo Y<select name="y" defaultValue={yMetric.key}><MetricOptions withScore={false} /></select></label>
          <label>Minutos mínimos<input name="minutos" type="number" min={0} defaultValue={min} /></label>
          <label>Idade máxima<input name="idade_max" type="number" min={14} max={60} defaultValue={ageMax ?? ""} /></label>
          <button type="submit" className="btn">Analisar</button>
        </form>
        {xStats && yStats && points.length > 0 ? <>
          <section className="card">
            <h2>Dispersão</h2>
            <p className="small muted">{points.length} atletas com as duas métricas. Selecione um ponto para abrir a ficha. O corte de idade filtra os pontos e preserva a referência estatística.</p>
            <svg viewBox="0 0 640 360" role="group" aria-label="Gráfico de dispersão dos atletas" className="sc-lab-chart">
              <rect x="90" y="20" width="520" height="275" fill="#fafafa" stroke="#d8dce0" />
              {fractions.map((v) => (
                <g key={v}>
                  <line x1={90 + v * 520} x2={90 + v * 520} y1="20" y2="295" stroke="#e5e7eb" />
                  <line x1="90" x2="610" y1={295 - v * 275} y2={295 - v * 275} stroke="#e5e7eb" />
                  <text x={90 + v * 520} y="312" textAnchor="middle">{fmtMetric(xMetric, xStats.min + (xStats.max - xStats.min) * v)}</text>
                  <text x="82" y={299 - v * 275} textAnchor="end">{fmtMetric(yMetric, yStats.min + (yStats.max - yStats.min) * v)}</text>
                </g>
              ))}
              <text x="350" y="339" textAnchor="middle">{xMetric.label}</text>
              <text x="17" y="158" transform="rotate(-90 17 158)" textAnchor="middle">{yMetric.label}</text>
              {points.map((p) => {
                const x = xStats.max === xStats.min ? .5 : (p.metrics[xMetric.key] - xStats.min) / (xStats.max - xStats.min);
                const y = yStats.max === yStats.min ? .5 : (p.metrics[yMetric.key] - yStats.min) / (yStats.max - yStats.min);
                return <a key={p.id} href={`/scouting/atleta/${p.id}`} aria-label={p.name}>
                  <circle cx={90 + x * 520} cy={295 - y * 275} r="4.5" fill="var(--accent)" opacity=".7">
                    <title>{p.name} · {fmtMetric(xMetric, p.metrics[xMetric.key])} × {fmtMetric(yMetric, p.metrics[yMetric.key])}</title>
                  </circle>
                </a>;
              })}
            </svg>
          </section>
          <section className="card table-wrap" style={{ marginTop: 14 }}>
            <h2>Distribuição da referência</h2>
            <Acervo matriz><table><thead><tr><th>Métrica</th><th>N</th><th>Menor valor</th><th>P10</th><th>P25</th><th>Mediana</th><th>P75</th><th>P90</th><th>Maior valor</th><th>Média</th><th>Desvio padrão</th></tr></thead>
              <tbody>{[{ metric: xMetric, stats: xStats }, { metric: yMetric, stats: yStats }].map(({ metric, stats }, i) => (
                <tr key={i}><td>{metric.label}</td><td>{stats.count}</td>{[stats.min, stats.p10, stats.p25, stats.median, stats.p75, stats.p90, stats.max, stats.mean, stats.sd].map((v, j) => <td key={j} className="num">{fmtMetric(metric, v)}</td>)}</tr>
              ))}</tbody>
            </table></Acervo>
          </section>
          <section className="card table-wrap" style={{ marginTop: 14 }}>
            <h2>Ranking pela métrica do eixo X</h2>
            <Acervo matriz><table><thead><tr><th>Atleta</th><th>Minutos</th><th>{xMetric.label}</th><th>Percentil X</th><th>{yMetric.label}</th><th>Percentil Y</th></tr></thead>
              <tbody>{ordered.map((p) => (
                <tr key={p.id}><td><PlayerLink id={p.id} name={p.name} sub={p.team} /></td><td>{p.minutes}</td>
                  <td>{fmtMetric(xMetric, p.metrics[xMetric.key])}</td><td><PctBar value={xPool.length >= 3 ? percentile(p.metrics[xMetric.key], xPool, xMetric.higherIsBetter) : null} benchmark="na referência selecionada" /></td>
                  <td>{fmtMetric(yMetric, p.metrics[yMetric.key])}</td><td><PctBar value={yPool.length >= 3 ? percentile(p.metrics[yMetric.key], yPool, yMetric.higherIsBetter) : null} benchmark="na referência selecionada" /></td>
                </tr>
              ))}</tbody>
            </table></Acervo>
          </section>
        </> : <Empty title="Sem atletas com as duas métricas">Ajuste a função, a minutagem ou as métricas.</Empty>}
      </>}
    </>
  );
}
