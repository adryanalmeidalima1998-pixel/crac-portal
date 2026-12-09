import Link from "next/link";
import { metricOf } from "../metrics";
import { Empty } from "../ui";
import { AGE_BANDS, type ProfileView, summarizeStyles } from "../profile-views";

type Point = { id: string; name: string; team: string; cluster: number | null; age: number | null; pct: Record<string, number>; minutes: number; prob: number | null; inTraining: boolean };
type Style = ReturnType<typeof summarizeStyles<Point>>[number];

export function ProfileCharts({ view, styles, keys, athleteId, links }: {
  view: Exclude<ProfileView, "mapa">; styles: Style[]; keys: string[]; athleteId?: string; links: Map<number, string>;
}) {
  if (!styles.length) return <Empty title="Sem estilos neste recorte">Selecione outra liga ou posição.</Empty>;
  const total = styles.reduce((sum, row) => sum + row.rows.length, 0);
  const focalStyle = styles.find((style) => style.rows.some((p) => p.id === athleteId));
  const athlete = focalStyle?.rows.find((p) => p.id === athleteId);
  const focusLabel = athlete && focalStyle ? (
    <p className="small"><Link href={`/scouting/atleta/${athlete.id}`}><b>{athlete.name}</b></Link> · {focalStyle.label} · {athlete.team}</p>
  ) : null;

  if (view === "caracteristicas") return (
    <section className="card">
      <h2>O que diferencia cada estilo?</h2>
      <p className="small muted">Leia uma linha por vez. Cada coluna mostra o percentil típico daquele estilo na métrica. P70 indica que o valor típico ficou acima de cerca de 70% da referência da função na liga. Use os números para comparar a mesma característica entre estilos.</p>
      {focusLabel}
      <div className="table-wrap">
        <table className="sc-profile-matrix">
          <thead><tr><th scope="col">Característica</th>{styles.map((style) => (
            <th scope="col" key={style.index}><StyleLink style={style} href={links.get(style.index)!} /><div className="small muted">{style.rows.length} registros</div></th>
          ))}</tr></thead>
          <tbody>{keys.map((key, i) => (
            <tr key={key}>
              <th scope="row">{metricOf(key)?.label ?? key}</th>
              {styles.map((style) => {
                const value = style.medians[i];
                return <td key={style.index}>{value === null ? <span className="small muted">Sem amostra</span> : (
                  <span className="sc-profile-heat" style={{ background: `rgba(74, 129, 107, ${0.06 + 0.25 * value / 100})` }}>P{value}</span>
                )}</td>;
              })}
            </tr>
          ))}</tbody>
        </table>
      </div>
    </section>
  );

  if (view === "idades") return (
    <section className="card">
      <h2>Qual a faixa de idade de cada estilo?</h2>
      <p className="small muted">Cada barra representa todos os registros daquele estilo. As cores mostram a proporção por idade, e a tabela traz os números exatos.</p>
      {focusLabel}
      <ul className="sc-profile-age-legend" aria-label="Faixas de idade">
        {AGE_BANDS.map((b) => <li key={b.label}><i style={{ background: b.color }} />{b.label}</li>)}
      </ul>
      <div className="sc-profile-chart">
        {styles.map((style) => (
          <div key={style.index}>
            <div className="sc-profile-bar-label"><StyleLink style={style} href={links.get(style.index)!} /><span>{style.rows.length} registros</span></div>
            <div className="sc-profile-bar" aria-hidden="true">
              {style.ages.map((count, index) => count ? (
                <span title={`${AGE_BANDS[index].label}: ${count}`} key={AGE_BANDS[index].label}
                  style={{ width: `${count / style.rows.length * 100}%`, background: AGE_BANDS[index].color }} />
              ) : null)}
            </div>
          </div>
        ))}
      </div>
      <div className="table-wrap" style={{ marginTop: 16 }}>
        <table className="sc-profile-matrix">
          <thead><tr><th scope="col">Estilo</th>{AGE_BANDS.map((band) => <th scope="col" key={band.label}>{band.label}</th>)}</tr></thead>
          <tbody>{styles.map((style) => <tr key={style.index}><th scope="row">{style.label}</th>
            {style.ages.map((count, i) => <td className="num" key={AGE_BANDS[i].label}>{count}</td>)}
          </tr>)}</tbody>
        </table>
      </div>
    </section>
  );

  return (
    <section className="card">
      <h2>Como os estilos se distribuem?</h2>
      <p className="small muted">{total.toLocaleString("pt-BR")} registros classificados neste recorte. Cada barra mostra a parcela de um estilo. Clique no nome para ver exemplos e acessar as fichas.</p>
      {focusLabel}
      <div className="sc-profile-chart">
        {styles.map((style) => {
          const share = style.rows.length / total * 100;
          return (
            <div key={style.index}>
              <div className="sc-profile-bar-label"><StyleLink style={style} href={links.get(style.index)!} />
                <b>{style.rows.length.toLocaleString("pt-BR")} · {share.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%</b>
              </div>
              <div className="sc-profile-bar" aria-hidden="true"><span style={{ width: `${share}%`, background: style.color }} /></div>
              {style.traits.length > 0 && <p className="small muted">{style.traits.join(" · ")}</p>}
            </div>
          );
        })}
      </div>
    </section>
  );
}

function StyleLink({ style, href }: { style: Style; href: string }) {
  return <Link href={href} className="sc-profile-style-link"><i style={{ background: style.color }} />{style.label}</Link>;
}
