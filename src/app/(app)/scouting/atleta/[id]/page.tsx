import { Acervo } from "@/components/acervo";
import Link from "next/link";
import { notFound } from "next/navigation";
import { appearances, getPlayer, leagueRankOf, listReports, playersByIds, scoutContext, searchPlayers, similarPlayers, watchOf } from "@/scouting/queries";
import { METRIC_GROUPS, POSITION_PROFILE, fmtMetric, metricOf } from "@/scouting/metrics";
import { attemptsOk } from "@/scouting/stats";
import { POS_GROUPS, isPosGroup } from "@/scouting/wyscout";
import { ActionForm, SubmitButton } from "@/scouting/ds/form";
import { saveReport, saveWatch } from "@/scouting/actions";
import { PrintButton } from "@/scouting/client";
import { lastOkRun, mlOf, modelsOf } from "@/scouting/ml-queries";
import { ComparisonMetrics } from "@/scouting/comparison-metrics";
import { PercentilePizza } from "@/scouting/percentile-pizza";
import { CONF_LABEL, DECISION_LABEL, FOOT_LABEL, LIST_LABEL, PctBar, PlayerLink, Radar, ScoreBadge, contract, money, tierOf } from "@/scouting/ui";

/** Probabilidade do GMM em linguagem de campo; acima de 99,5% não faz sentido mostrar decimal. */
function fitLabel(p: number) {
  const pct = p >= 0.995 ? ">99%" : `${Math.round(p * 100)}%`;
  return `${p >= 0.9 ? "forte" : p >= 0.6 ? "moderado" : "na fronteira entre estilos"} (${pct})`;
}

export default async function AtletaPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ comparar?: string; q?: string }>;
}) {
  const ctx = await scoutContext();
  const { id } = await params;
  const p = await getPlayer(ctx.tenant.id, id);
  if (!p) notFound();
  const t = ctx.tenant.id;
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 100) : "";
  const compareId = typeof sp.comparar === "string" ? sp.comparar : "";
  const [apps, watch, reports, ml, run, similar, leagueRank, compared, search] = await Promise.all([
    appearances(t, p.playerKey), watchOf(t, p.playerKey), listReports(t, p.playerKey), mlOf(t, p.id), lastOkRun(t, p.ds.tenantId === t ? "private" : "shared"),
    similarPlayers(t, p), leagueRankOf(t, p, p.ds.minMinutes), playersByIds(t, compareId ? [compareId] : []),
    q.length >= 2 ? searchPlayers(t, { q, group: p.posGroup ?? undefined, eligibleOnly: false }, 20) : null,
  ]);
  const opponent = compared.find((candidate) => candidate.id !== p.id);
  const candidates = search?.rows.filter((candidate) => candidate.id !== p.id) ?? [];
  const comparisonHref = (id: string) => `?comparar=${id}#comparacao`;
  const models = run && ml && p.posGroup ? await modelsOf(t, run.id, p.posGroup) : [];
  const archModel = models.find((m) => m.kind === "archetypes");
  const simModel = models.find((m) => m.kind === "similarity");
  const myCluster = archModel?.clusters.find((c) => c.index === ml?.cluster) ?? null;
  const g = isPosGroup(p.posGroup) ? p.posGroup : null;
  const radar = g ? POSITION_PROFILE[g].radar : [];
  const canWrite = ctx.role !== "viewer";
  const lowSample = p.minutes < p.ds.minMinutes;
  const strengths = radar.filter((k) => (p.pct[k] ?? -1) >= 75);
  const weak = radar.filter((k) => Number.isFinite(p.pct[k]) && p.pct[k] <= 30);

  return (
    <article className="sc-player-page">
      <div className="sc-hero">
        <div className="sc-hero-main">
          <div className="sc-eyebrow">{p.ds.name} · {p.ds.season} · {g ? POS_GROUPS[g].label : "Posição não classificada"}</div>
          <h1>{p.name}</h1>
          <p>{p.team}{p.teamPeriod && p.teamPeriod !== p.team ? ` (no período: ${p.teamPeriod})` : ""} · {p.positions || "-"}</p>
          <div className="toolbar no-print" style={{ marginTop: 14 }}>
            <a className="btn btn-ghost" href="#comparacao">Comparar na ficha</a>
            {g && <Link className="btn btn-ghost" href={`/scouting/ranking-perfis?liga=${p.datasetId}&grupo=${g}`}>Ranking por perfil</Link>}
            <a className="btn btn-ghost" href="#semelhantes">Atletas semelhantes</a>
            {canWrite && <>
              <Link className="btn btn-ghost" href={`/scouting/listas-preferenciais?atleta=${p.id}`}>Adicionar à lista preferencial</Link>
              <Link className="btn btn-ghost" href={`/scouting/times-shadow?atleta=${p.id}`}>Adicionar ao Shadow</Link>
              <a className="btn btn-ghost" href="#parecer">Escrever parecer</a>
            </>}
            <PrintButton label="Gerar PDF da ficha" />
          </div>
        </div>
        <div className="sc-hero-score">
          <span>Nota do perfil</span>
          <b className={`sc-${tierOf(p.score)}`}>{p.score ?? "-"}</b>
          <small>média dos percentis das métricas-chave de {g ? POS_GROUPS[g].label.toLowerCase() : "-"}</small>
        </div>
      </div>

      <section className="sc-facts">
        <div><span>Idade</span><b>{p.age ?? "-"}</b>{p.birthYear && <small>nasc. ≈ {p.birthYear}</small>}</div>
        <div><span>Pé</span><b>{p.foot ? FOOT_LABEL[p.foot] : "-"}</b></div>
        <div><span>Altura</span><b>{p.height ? `${p.height} cm` : "-"}</b>{p.weight && <small>{p.weight} kg</small>}</div>
        <div><span>Nacionalidade</span><b>{p.nationality ?? "-"}</b></div>
        <div><span>Jogos</span><b>{p.matches}</b></div>
        <div><span>Minutos</span><b>{p.minutes.toLocaleString("pt-BR")}</b>{lowSample && <small className="sc-warn">abaixo do mínimo da liga ({p.ds.minMinutes}')</small>}</div>
        <div><span>Contrato até</span><b>{contract(p.contractEnd)}</b></div>
        <div><span>Valor de mercado</span><b>{money(p.marketValue)}</b><small>fonte: Wyscout</small></div>
      </section>
      {leagueRank && (
        <p className="small"><Link href={`/scouting/ligas/${p.ds.slug}?temporada=${encodeURIComponent(p.ds.season)}`}><b>{leagueRank.rank}º de {leagueRank.total}</b> na liga{leagueRank.pct === null ? "" : ` · P${leagueRank.pct} geral`}</Link> · ranking pela nota de perfil</p>
      )}

      <div className="sc-two">
        <section className="card">
          <h2>Perfil da posição</h2>
          {g ? (
            <>
              <div className="sc-two">
                <div><h3>Radar</h3><Radar keys={radar} series={[{ label: p.name, color: "var(--accent)", pct: p.pct }]} /></div>
                <div><h3>Pizza de percentis</h3><PercentilePizza keys={radar} pct={p.pct} /></div>
              </div>
              <table className="sc-mini">
                <tbody>
                  {radar.map((k) => (
                    <tr key={k}><td>{metricOf(k)?.label}</td><td className="num"><b>{fmtMetric(metricOf(k), p.metrics[k])}</b></td><td style={{ width: 150 }}><PctBar value={p.pct[k]} /></td></tr>
                  ))}
                </tbody>
              </table>
            </>
          ) : <p className="muted small">Posição sem grupo de comparação no Wyscout.</p>}
        </section>
        <section className="card">
          <h2>Leitura dos números</h2>
          <p className="small muted" style={{ marginTop: 0 }}>Evidência estatística contra {g ? POS_GROUPS[g].label.toLowerCase() : "a liga"} da {p.ds.name}. Não substitui o vídeo.</p>
          <div className="sc-read">
            <div><h3>Pontos fortes nos dados</h3>{strengths.length ? <ul>{strengths.map((k) => <li key={k}>{metricOf(k)?.label} <b>P{p.pct[k]}</b></li>)}</ul> : <p className="muted small">Nenhuma métrica-chave acima do percentil 75.</p>}</div>
            <div><h3>Pontos de atenção nos dados</h3>{weak.length ? <ul>{weak.map((k) => <li key={k}>{metricOf(k)?.label} <b>P{p.pct[k]}</b></li>)}</ul> : <p className="muted small">Nenhuma métrica-chave abaixo do percentil 30.</p>}</div>
            <div><h3>Confiança da amostra</h3><p className="small" style={{ margin: 0 }}>{lowSample ? `Baixa: ${p.minutes}' jogados, abaixo dos ${p.ds.minMinutes}' de referência da liga.` : p.minutes >= p.ds.minMinutes * 2 ? `Boa: ${p.minutes}' jogados.` : `Moderada: ${p.minutes}' jogados.`}</p></div>
            <div><h3>Exige vídeo</h3><p className="small" style={{ margin: 0 }}>Velocidade, tomada de decisão, posicionamento sem bola e comportamento em transição não aparecem na planilha.</p></div>
          </div>
          {watch && <div className="sc-watch-pill">Na sua lista: <b>{LIST_LABEL[watch.list]}</b>{watch.notes && <span> · {watch.notes}</span>}</div>}
          {canWrite && (
            <ActionForm action={saveWatch} className="stack no-print sc-watch-form">
              <input type="hidden" name="playerId" value={p.id} />
              <div className="form-row">
                <label>{watch ? "Mover para" : "Adicionar à lista"}
                  <select name="list" defaultValue={watch?.list ?? "monitorar"}><option value="monitorar">Monitorar</option><option value="alvo">Alvo de mercado</option><option value="carteira">Carteira (representado)</option></select>
                </label>
                <label>Observação<input name="notes" defaultValue={watch?.notes ?? ""} maxLength={4000} placeholder="Ex.: falar com o empresário em dezembro" /></label>
              </div>
              <div><SubmitButton>{watch ? "Atualizar" : "Adicionar"}</SubmitButton></div>
            </ActionForm>
          )}
        </section>
      </div>

      <section className="card" id="comparacao">
        <h2>Comparar com outro atleta</h2>
        <form method="get" action={`/scouting/atleta/${p.id}#comparacao`} className="sc-filters no-print">
          <label className="sc-f-q">Nome ou clube<input name="q" defaultValue={q} minLength={2} maxLength={100} required /></label>
          <button type="submit" className="btn">Buscar</button>
          <Link className="btn btn-ghost" href={`/scouting/comparar?ids=${p.id}${opponent ? `,${opponent.id}` : ""}`}>Comparação completa</Link>
        </form>
        {q.length >= 2 && (candidates.length ? (
          <ul className="sc-list no-print">{candidates.map((candidate) => (
            <li key={candidate.id} className="sc-sim">
              <PlayerLink id={candidate.id} name={candidate.name} sub={`${candidate.team} · ${candidate.league} ${candidate.season}`} />
              <Link className="btn btn-ghost" href={comparisonHref(candidate.id)}>Comparar</Link>
            </li>
          ))}</ul>
        ) : <p className="small muted">Nenhum outro atleta encontrado para essa busca na mesma função.</p>)}
        {opponent ? (
          <>
            <p className="small"><Link href={`/scouting/atleta/${opponent.id}`}><b>{opponent.name}</b></Link> · {opponent.team} · {opponent.league} {opponent.season} · {opponent.minutes} min</p>
            <ComparisonMetrics players={[p, opponent]} profileOnly />
            <Link className="small no-print" href={`/scouting/atleta/${p.id}#comparacao`}>Remover comparação</Link>
          </>
        ) : !q && <p className="small muted">Busque outro atleta da mesma função ou escolha um dos semelhantes abaixo.</p>}
      </section>

      {ml?.archetype && archModel && (
        <section className="card sc-ml">
          <div className="sc-ml-main">
            <div className="sc-eyebrow">Estilo de jogo · Machine Learning</div>
            <h3>{ml.archetype}</h3>
            <p>
              Encaixe no grupo: <b>{fitLabel(ml.archetypeProb ?? 0)}</b>
              {!ml.inTraining && <span className="sc-warn"> · classificado com amostra abaixo da minutagem da liga</span>}
            </p>
            {myCluster && myCluster.traits.length > 0 && <p className="small">Onde ele é mais forte do que o próprio padrão: {myCluster.traits.join(", ")}.</p>}
            <div className="sc-ml-peers">
              {archModel.clusters.map((c) => (
                <Link key={c.index} href={`/scouting/busca?grupo=${p.posGroup}&arq=${encodeURIComponent(c.label)}`} className={c.index === ml.cluster ? "is-me" : undefined}>
                  {c.label} <span>{c.size}</span>
                </Link>
              ))}
            </div>
          </div>
          <div className="sc-ml-model">
            <div className="sc-eyebrow">Modelo</div>
            <dl>
              <dt>Algoritmo</dt><dd>Gaussian Mixture sobre o estilo (percentis centrados no próprio atleta)</dd>
              <dt>Nº de grupos</dt><dd>{String(archModel.params.k)}, escolhido pelo BIC</dd>
              <dt>Treino</dt><dd>{archModel.nTrain} {POS_GROUPS[g as keyof typeof POS_GROUPS]?.label.toLowerCase()} com minutagem da liga</dd>
              {typeof archModel.metrics.silhouette === "number" && <><dt>Silhouette</dt><dd>{String(archModel.metrics.silhouette)}</dd></>}
              {simModel && <><dt>Similaridade</dt><dd>PCA com {String(simModel.params.components)} componentes ({Math.round(Number(simModel.metrics.explained_variance) * 100)}% da variância)</dd></>}
              <dt>Treinado em</dt><dd>{run!.startedAt.toLocaleDateString("pt-BR")} · serviço Python v{run!.summary.version ?? "-"}</dd>
            </dl>
            <Link className="small" href={`/scouting/mapa?grupo=${p.posGroup}&destaque=${p.id}`}>Ver no mapa de perfis</Link>
          </div>
        </section>
      )}

      <section className="card">
        <h2>Todas as métricas</h2>
        <div className="sc-metric-groups">
          {METRIC_GROUPS.map((grp) => {
            const items = grp.metrics.filter((m) => Number.isFinite(p.metrics[m.key]));
            if (!items.length || (grp.id === "goleiros" && g !== "GK")) return null;
            return (
              <div key={grp.id} className="sc-metric-group">
                <h3>{grp.label}</h3>
                {items.map((m) => (
                  <div key={m.key} className="sc-metric-row">
                    <span>{m.label}{m.attempts && !attemptsOk(m, p.metrics) && <small className="muted"> (menos de {m.attempts.min} {m.attempts.label})</small>}</span>
                    <b className="num">{fmtMetric(m, p.metrics[m.key])}</b>
                    <PctBar value={p.pct[m.key]} />
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      </section>

      <div className="sc-two">
        <section className="card">
          <h2 id="semelhantes">Cinco atletas mais semelhantes</h2>
          <p className="small muted">Mesma função, minutagem mínima de cada liga e distância entre os percentis em comum. Cada atleta aparece uma vez.</p>
          {similar.length === 0 ? <p className="muted small">Sem perfis comparáveis com minutagem suficiente.</p> : (
            <ul className="sc-list">
              {similar.map((s) => (
                <li key={s.id} className="sc-sim">
                  <PlayerLink id={s.id} name={s.name} sub={`${s.team} · ${s.age ?? "-"} anos · ${s.league} ${s.season}`} />
                  <span className="sc-sim-val" title="Índice de semelhança de perfil (0–100)">{s.sim}/100</span>
                  <Link className="small no-print" href={comparisonHref(s.id)}>Comparar</Link>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="card">
          <h2>Na base de scouting</h2>
          <Acervo><table className="sc-mini">
            <thead><tr><th>Liga</th><th>Clube</th><th className="num">Min</th><th className="num">Nota</th></tr></thead>
            <tbody>
              {apps.map((a) => (
                <tr key={a.id} className={a.id === p.id ? "sc-current" : undefined}>
                  <td><Link href={`/scouting/atleta/${a.id}`}>{a.league} {a.season}</Link></td><td>{a.team}</td><td className="num">{a.minutes}</td><td className="num"><ScoreBadge value={a.score} /></td>
                </tr>
              ))}
            </tbody>
          </table></Acervo>
          {reports.length > 0 && (
            <>
              <h2 style={{ marginTop: 18 }}>Pareceres</h2>
              <ul className="sc-list">
                {reports.map((r) => <li key={r.id}><Link href={`/scouting/pareceres/${r.id}`}><b className={`sc-dec sc-dec-${r.decision}`}>{DECISION_LABEL[r.decision]}</b><small>{r.createdAt.toLocaleDateString("pt-BR")} · confiança {CONF_LABEL[r.confidence].toLowerCase()}</small></Link></li>)}
              </ul>
            </>
          )}
        </section>
      </div>

      {canWrite && (
        <section className="card no-print" id="parecer">
          <h2>Novo parecer</h2>
          <p className="small muted" style={{ marginTop: 0 }}>Separe o que os números mostram do que só o vídeo confirma. Não afirme velocidade, intensidade ou 1x1 sem evidência.</p>
          <ActionForm action={saveReport}>
            <input type="hidden" name="playerId" value={p.id} />
            <div className="form-row">
              <label>Nível atual<input name="levelNow" maxLength={120} placeholder="Ex.: titular de Série B" /></label>
              <label>Projeção (2 anos)<input name="projection" maxLength={120} placeholder="Ex.: Série A de meio de tabela" /></label>
              <label>Teto<input name="ceiling" maxLength={120} placeholder="Ex.: Série A / exterior médio" /></label>
              <label>Confiança<select name="confidence" defaultValue="moderada"><option value="alta">Alta</option><option value="moderada">Moderada</option><option value="baixa">Baixa</option></select></label>
            </div>
            <label>Perfil do atleta<textarea name="profile" rows={3} maxLength={6000} placeholder="Como joga, função, comportamento com e sem bola" /></label>
            <div className="form-row">
              <label>Qualidades<textarea name="qualities" rows={4} maxLength={6000} defaultValue={strengths.map((k) => `${metricOf(k)?.label} (P${p.pct[k]})`).join("\n")} /></label>
              <label>Pontos de atenção<textarea name="attention" rows={4} maxLength={6000} defaultValue={weak.map((k) => `${metricOf(k)?.label} (P${p.pct[k]})`).join("\n")} /></label>
            </div>
            <div className="form-row">
              <label>Encaixe / mercado<textarea name="fit" rows={3} maxLength={6000} placeholder="Para que tipo de clube e modelo de jogo serve; viabilidade" /></label>
              <label>O que exige vídeo<textarea name="videoCheck" rows={3} maxLength={4000} placeholder="O que precisa ser confirmado assistindo" /></label>
            </div>
            <fieldset className="sc-decision">
              <legend>Decisão</legend>
              {(["recomendo", "acompanharia", "nao_recomendo"] as const).map((d) => (
                <label key={d} className={`sc-dec-opt sc-dec-${d}`}><input type="radio" name="decision" value={d} required /> {DECISION_LABEL[d]}</label>
              ))}
            </fieldset>
            <div><SubmitButton>Salvar parecer</SubmitButton></div>
          </ActionForm>
        </section>
      )}
      <footer className="sc-print-foot">Ficha gerada no Portal do CRAC. Dados: Wyscout ({p.ds.name} {p.ds.season}, atualizado em {p.ds.updatedAt.toLocaleDateString("pt-BR")}).</footer>
    </article>
  );
}
