import Link from "next/link";
import { lastOkRun, mapPoints, modelsOf } from "@/scouting/ml-queries";
import { canImportScouting, listDatasets, scoutContext } from "@/scouting/queries";
import { ProfileCharts } from "@/scouting/pages/profile-charts";
import { PROFILE_COLORS, PROFILE_VIEWS, summarizeStyles } from "@/scouting/profile-views";
import { POSITION_PROFILE, metricOf } from "@/scouting/metrics";
import { POS_GROUPS, POS_GROUP_KEYS, isPosGroup } from "@/scouting/wyscout";
import { ActionForm, SubmitButton } from "@/scouting/ds/form";
import { trainTenantProfiles } from "@/scouting/ml-actions";
import { AutoSelect } from "@/scouting/client";
import { Empty, PageHead } from "@/scouting/ui";

const W = 760;
const H = 520;
const PAD = 34;
export const maxDuration = 180;

/** Rótulo do eixo: as métricas que mais puxam o componente para cada lado. */
function axis(loadings: Record<string, number[]>, i: 0 | 1) {
  const items = Object.entries(loadings).map(([k, v]) => ({ k, v: v[i] })).sort((a, b) => a.v - b.v);
  const name = (k: string) => metricOf(k)?.short.toLowerCase() ?? k;
  return { neg: items.slice(0, 2).map((x) => name(x.k)).join(", "), pos: items.slice(-2).reverse().map((x) => name(x.k)).join(", ") };
}

export default async function MapaPage({ searchParams }: { searchParams: Promise<{ grupo?: string; liga?: string; destaque?: string; visao?: string; estilo?: string }> }) {
  const ctx = await scoutContext();
  const sp = await searchParams;
  const t = ctx.tenant.id;
  const available = await listDatasets(t);
  const hasPrivate = available.some((d) => d.tenantId === t && d.rowCount > 0);
  const datasets = available.filter((d) => d.tenantId === (hasPrivate ? t : null));
  const run = await lastOkRun(t, hasPrivate ? "private" : "shared");
  const canTrain = hasPrivate && canImportScouting(ctx.role);
  const stale = !!run && datasets.some((d) => d.updatedAt > run.startedAt);
  const trainButton = canTrain ? (
    <ActionForm action={trainTenantProfiles} className="stack">
      <div><SubmitButton variant="ghost">{run ? "Atualizar modelos" : "Treinar mapa"}</SubmitButton></div>
    </ActionForm>
  ) : null;
  const trainedGroups = POS_GROUP_KEYS.filter((g) => run?.summary.groups?.[g]?.trained);
  const group = isPosGroup(sp.grupo) && trainedGroups.includes(sp.grupo) ? sp.grupo : trainedGroups[0];
  const datasetId = datasets.some((d) => d.id === sp.liga) ? sp.liga : undefined;

  if (!run || !group) {
    return (
      <>
        <PageHead eyebrow="Machine Learning" title="Mapa de perfis">{trainButton}</PageHead>
        <Empty title={datasets.length ? "O mapa ainda não foi treinado" : "Nenhuma competição com dados"}>
          {canTrain ? "Use Treinar mapa para processar os atletas desta base." : "O mapa aparece após o treinamento da base."}
        </Empty>
      </>
    );
  }

  const view = PROFILE_VIEWS.find((item) => item.id === sp.visao)?.id ?? (sp.destaque ? "mapa" : "estilos");
  const [points, models] = await Promise.all([mapPoints(t, run.id, group, datasetId, view === "caracteristicas"), modelsOf(t, run.id, group)]);
  const arch = models.find((m) => m.kind === "archetypes");
  const map = models.find((m) => m.kind === "map");
  if (!arch || !map) return <Empty title="Modelo indisponível para a posição">{trainButton}</Empty>;
  const loadings = (map.params.loadings ?? {}) as Record<string, number[]>;
  const variance = (map.metrics.explained_variance ?? []) as number[];
  const bic = (arch.metrics.bic ?? {}) as Record<string, number>;
  const ax = axis(loadings, 0);
  const ay = axis(loadings, 1);
  const xs = [0, ...points.map((p) => p.x ?? 0)];
  const ys = [0, ...points.map((p) => p.y ?? 0)];
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const sx = (v: number) => PAD + ((v - x0) / (x1 - x0 || 1)) * (W - PAD * 2);
  const sy = (v: number) => H - PAD - ((v - y0) / (y1 - y0 || 1)) * (H - PAD * 2);
  const keys = POSITION_PROFILE[group].radar;
  const styles = summarizeStyles(points, arch.clusters, view === "caracteristicas" ? keys : []);
  const colorOf = new Map(arch.clusters.map((c, i) => [c.index, PROFILE_COLORS[i % PROFILE_COLORS.length]]));
  const selectedStyle = styles.find((style) => String(style.index) === sp.estilo);
  const examples = (selectedStyle?.rows ?? []).filter((p) => p.inTraining)
    .sort((a, b) => (b.prob ?? 0) - (a.prob ?? 0) || b.minutes - a.minutes || a.id.localeCompare(b.id));
  const uniqueExamples = [...new Set(examples.map((p) => p.playerKey))].slice(0, 6)
    .map((key) => examples.find((p) => p.playerKey === key)!);
  const styleLabel = (cluster: number | null) => arch.clusters.find((c) => c.index === cluster)?.label;
  const link = (nextView: typeof view, nextGroup = group, style?: number) => {
    const params = new URLSearchParams({ grupo: nextGroup, visao: nextView });
    if (datasetId) params.set("liga", datasetId);
    if (sp.destaque && nextGroup === group) params.set("destaque", sp.destaque);
    if (style !== undefined) params.set("estilo", String(style));
    return `?${params}${style === undefined ? "" : "#atletas-do-estilo"}`;
  };
  const styleLinks = new Map(styles.map((style) => [style.index, link(view, group, style.index)]));
  const focus = points.find((p) => p.id === sp.destaque);
  const bicVals = Object.values(bic);
  const [bMin, bMax] = [Math.min(...bicVals), Math.max(...bicVals)];

  return (
    <>
      <PageHead
        eyebrow="Jeitos de jogar"
        title="Mapa de perfis"
        sub="Escolha uma posição e veja quais estilos aparecem, como eles se diferenciam e quem joga de cada jeito."
      >{trainButton}<Link className="btn btn-ghost" href="/scouting/ranking-perfis">Ranking por perfil</Link></PageHead>
      {stale && <p className="small muted">Há importações mais recentes que o modelo. Atualize para incluir os novos dados.</p>}
      <div className="sc-group-tabs">
        {trainedGroups.map((g) => (
          <Link key={g} href={link(view, g)} aria-current={g === group ? "page" : undefined}>
            {POS_GROUPS[g].label}
          </Link>
        ))}
      </div>
      <form className="sc-filters" method="get">
        <input type="hidden" name="grupo" value={group} />
        <input type="hidden" name="visao" value={view} />
        {sp.destaque && <input type="hidden" name="destaque" value={sp.destaque} />}
        <label>Liga
          <AutoSelect name="liga" defaultValue={datasetId ?? ""}>
            <option value="">Todas as ligas da base</option>
            {datasets.map((d) => <option key={d.id} value={d.id}>{d.name} {d.season}</option>)}
          </AutoSelect>
        </label>
      </form>

      <nav className="sc-group-tabs" aria-label="Visualizações dos perfis">
        {PROFILE_VIEWS.map((item) => (
          <Link key={item.id} href={link(item.id, group)} aria-current={view === item.id ? "page" : undefined}>{item.label}</Link>
        ))}
      </nav>
      {!points.length ? <Empty title="Sem atletas neste recorte">Selecione outra liga ou posição.</Empty>
        : view !== "mapa" ? <ProfileCharts view={view} styles={styles} keys={keys} athleteId={sp.destaque} links={styleLinks} />
        : <div className="sc-map-layout">
        <section className="card sc-map-card">
          <svg viewBox={`0 0 ${W} ${H}`} className="sc-map" role="img" aria-label={`Mapa de perfis de ${POS_GROUPS[group].label}`}>
            <line x1={PAD} y1={sy(0)} x2={W - PAD} y2={sy(0)} className="sc-map-axis" />
            <line x1={sx(0)} y1={PAD} x2={sx(0)} y2={H - PAD} className="sc-map-axis" />
            <text x={W - PAD} y={H - 10} textAnchor="end" className="sc-map-axlabel">mais {ax.pos} →</text>
            <text x={PAD} y={H - 10} className="sc-map-axlabel">← mais {ax.neg}</text>
            <text x={12} y={PAD} className="sc-map-axlabel" transform={`rotate(-90 12 ${PAD})`} textAnchor="end">mais {ay.pos} →</text>
            {points.map((p) => (
              <a key={p.id} href={`/scouting/atleta/${p.id}`}>
                <circle
                  cx={sx(p.x ?? 0)} cy={sy(p.y ?? 0)} r={p.id === focus?.id ? 8 : 5.2}
                  fill={p.inTraining ? colorOf.get(p.cluster ?? -1) ?? "#a1a1aa" : "#fff"}
                  stroke={colorOf.get(p.cluster ?? -1) ?? "#a1a1aa"} strokeWidth={p.inTraining ? 1 : 1.6}
                  opacity={focus && p.id !== focus.id ? 0.55 : 0.9}
                >
                  <title>{`${p.name} (${p.team}, ${p.age ?? "-"} anos) · ${styleLabel(p.cluster) ?? p.archetype ?? "Estilo indisponível"} · ${p.league} ${p.season} · ${p.minutes}'`}</title>
                </circle>
              </a>
            ))}
            {focus && (
              <g>
                <circle cx={sx(focus.x ?? 0)} cy={sy(focus.y ?? 0)} r={14} fill="none" stroke="#18181b" strokeWidth={1.5} />
                <text x={sx(focus.x ?? 0) + 17} y={sy(focus.y ?? 0) + 4} className="sc-map-focus">{focus.name}</text>
              </g>
            )}
          </svg>
          <p className="small muted" style={{ margin: "6px 4px 0" }}>
            Cada ponto abre a ficha de um atleta. Pontos próximos têm perfis parecidos. Pontos vazados indicam atletas abaixo da minutagem de referência.
          </p>
        </section>
        <aside className="grid" style={{ gap: 14, alignContent: "start" }}>
          <section className="card">
            <h2>Estilos encontrados</h2>
            {styles.map((c) => (
              <div key={c.index} className="sc-legend-row">
                <i style={{ background: c.color }} />
                <div>
                  <Link href={styleLinks.get(c.index)!}><b>{c.label}</b></Link> <span className="muted small">{c.rows.length} registros</span>
                  {c.traits.length > 0 && <div className="small muted">Acima do próprio padrão em: {c.traits.join(", ")}</div>}
                </div>
              </div>
            ))}
          </section>
          <details className="card">
            <summary>Detalhes técnicos do modelo</summary>
            <p className="small" style={{ marginTop: 0 }}>
              {Object.keys(bic).length > 1
                ? `Testamos de ${Math.min(...Object.keys(bic).map(Number))} a ${Math.max(...Object.keys(bic).map(Number))} grupos e ficamos com o menor BIC (equilíbrio entre explicar os dados e não inventar grupo).`
                : `Com ${arch.nTrain} atletas no treino, o máximo seguro é ${Object.keys(bic)[0]} grupos (pelo menos 12 por grupo). Mais ligas na base liberam mais estilos.`}
            </p>
            <div className="sc-bic">
              {Object.entries(bic).map(([k, v]) => (
                <div key={k} className={Number(k) === Number(arch.params.k) ? "is-best" : undefined}>
                  <span>k={k}</span>
                  <i style={{ width: `${20 + 80 * ((v - bMin) / (bMax - bMin || 1))}%` }} />
                  <b className="num">{Math.round(v)}</b>
                </div>
              ))}
            </div>
            <dl className="sc-dl">
              <dt>Variação nos eixos</dt><dd>{Math.round((variance[0] ?? 0) * 100)}% horizontal · {Math.round((variance[1] ?? 0) * 100)}% vertical</dd>
              <dt>Atletas no treino</dt><dd>{arch.nTrain}</dd>
              {typeof arch.metrics.silhouette === "number" && <><dt>Silhouette</dt><dd>{String(arch.metrics.silhouette)}</dd></>}
              <dt>Treinado em</dt><dd>{run.startedAt.toLocaleString("pt-BR")}</dd>
            </dl>
            <p className="small muted" style={{ marginBottom: 0 }}>Silhouette baixo é esperado: estilos de jogo formam um contínuo, não caixas fechadas. Por isso cada atleta tem a probabilidade de pertencer ao grupo, não um rótulo absoluto.</p>
          </details>
        </aside>
      </div>}
      {selectedStyle && <section id="atletas-do-estilo" className="card" style={{ marginTop: 16 }}>
        <h2>{selectedStyle.label} · exemplos no recorte</h2>
        <p className="small muted">Até seis atletas com minutagem de referência, ordenados pelo encaixe no estilo.</p>
        <ul className="sc-list">
          {uniqueExamples.map((p) => <li key={p.id}><Link href={`/scouting/atleta/${p.id}`}>
              <b>{p.name}</b><small>{p.team} · {p.league} {p.season} · {p.age === null ? "" : `${p.age} anos · `}{p.minutes.toLocaleString("pt-BR")} min</small>
            </Link></li>)}
        </ul>
        {!uniqueExamples.length && <p className="small muted">Sem exemplos com a minutagem de referência neste recorte.</p>}
      </section>}
    </>
  );
}
