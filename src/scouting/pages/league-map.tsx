"use client";

import Link from "next/link";
import { useMemo, useRef, useState, type PointerEvent } from "react";
import { leagueSlice, normalizeLeagueName, WORLD_COUNTRIES, WORLD_SIZE, type LeagueMapEntry } from "../league-map-data";

const format = new Intl.NumberFormat("pt-BR");
const dateFormat = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo" });
const kinds: Record<string, string> = { copa: "Copa", base: "Base", liga: "Liga" };
type CountryGroup = ReturnType<typeof leagueSlice>[number];
type View = { zoom: number; x: number; y: number };
const home: View = { zoom: 1, x: 0, y: 0 };
const { width, height } = WORLD_SIZE;
const bounded = (value: number, max: number) => Math.min(max, Math.max(0, value));

export function LeagueMap({ entries }: { entries: LeagueMapEntry[] }) {
  const [season, setSeason] = useState("");
  const [country, setCountry] = useState<string>();
  const [search, setSearch] = useState("");
  const seasons = useMemo(() => [...new Set(entries.flatMap((e) => e.seasons.map((s) => s.season)))].sort((a, b) => b.localeCompare(a)), [entries]);
  const groups = useMemo(() => leagueSlice(entries, season), [entries, season]);
  const selected = groups.find((group) => group.key === country);
  const located = groups.filter((g) => !g.key.startsWith("extra:") && g.loaded > 0).length;
  const total = groups.reduce((sum, group) => sum + group.loaded, 0);
  const records = groups.reduce((sum, group) => sum + group.records, 0);
  const query = normalizeLeagueName(search);
  const matches = groups.filter((group) =>
    [group.name, ...group.competitions.map(({ entry }) => entry.country)]
      .some((name) => normalizeLeagueName(name).includes(query)),
  );

  function changeSeason(value: string) {
    setSeason(value);
    setCountry((key) => leagueSlice(entries, value).some((g) => g.key === key) ? key : undefined);
  }

  return (
    <>
      <div className="league-map-summary">
        <dl>
          <div><dt>Países com dados</dt><dd>{format.format(located)}</dd></div>
          <div><dt>Competições com dados</dt><dd>{format.format(total)}</dd></div>
          <div><dt>Registros de atletas</dt><dd>{format.format(records)}</dd></div>
        </dl>
        <label>Temporada<select value={season} onChange={(event) => changeSeason(event.target.value)}>
          <option value="">Última de cada competição</option>
          {seasons.map((item) => <option key={item}>{item}</option>)}
        </select></label>
      </div>
      <div className="league-map-layout">
        <WorldMap groups={groups} country={country} onSelect={setCountry} />
        <section className="card league-map-panel" aria-labelledby="league-map-panel-title">
          {selected ? <>
            <header>
              <button className="league-map-back" type="button" onClick={() => setCountry(undefined)}>← Todos os países</button>
              <h2 id="league-map-panel-title">{selected.name}</h2>
              <p className="small muted">{selected.loaded} {selected.loaded === 1 ? "competição com dados" : "competições com dados"}
                {selected.loaded > 0 && ` · ${format.format(selected.records)} registros`}</p>
            </header>
            <ul className="league-map-list league-map-competitions">
              {selected.competitions.map(({ entry, selected: dataset }) => (
                <li key={entry.id}>
                  <Link prefetch={false} href={dataset
                    ? `/scouting/ligas/${entry.slug}?temporada=${encodeURIComponent(dataset.season)}`
                    : `/scouting/importacoes?liga=${encodeURIComponent(entry.id)}`}>
                    <div>
                      <strong>{entry.name}</strong>
                      <small>{kinds[entry.kind] ?? "Competição"}{dataset
                        ? ` · ${dataset.season} · ${dataset.privateBase ? "Base privada" : "Base compartilhada"}`
                        : " · Aguardando planilha"}</small>
                      {dataset && <small>Atualizada {dateFormat.format(new Date(dataset.updated))}</small>}
                    </div>
                    <div className="league-map-row-count">
                      {dataset ? <b>{format.format(dataset.rows)}<small>atletas</small></b> : <small>Importar</small>}
                      <span aria-hidden="true">›</span>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          </> : <>
            <header>
              <h2 id="league-map-panel-title">Competições por país</h2>
              <p className="small muted">Selecione um país no mapa ou na lista.</p>
              <label className="league-map-search">Buscar país<input type="search" placeholder="Ex.: Brasil" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
            </header>
            {matches.length ? <ul className="league-map-list">
              {matches.map((group) => <li key={group.key}>
                <button type="button" onClick={() => setCountry(group.key)}>
                  <span className={`league-map-code ${group.loaded ? "has-data" : ""}`}>{group.key.startsWith("extra:") ? "—" : group.key}</span>
                  <span className="league-map-country-name"><strong>{group.name}</strong><small>{group.region || "Competições"}</small></span>
                  <span className="league-map-row-count">
                    {group.loaded ? <b>{group.loaded}<small>com dados</small></b> : <small>Aguardando planilha</small>}
                    <span aria-hidden="true">›</span>
                  </span>
                </button>
              </li>)}
            </ul> : <p className="league-map-empty muted small">{groups.length ? "Nenhum país encontrado." : "Nenhuma competição com dados neste recorte."}</p>}
          </>}
        </section>
      </div>
    </>
  );
}

function WorldMap({ groups, country, onSelect }: { groups: CountryGroup[]; country?: string; onSelect: (value?: string) => void }) {
  const [view, setView] = useState(home);
  const [hover, setHover] = useState<string>();
  const drag = useRef<{ origin: View; x: number; y: number; moved: boolean } | null>(null);
  const suppressClick = useRef(false);
  const byCountry = new Map(groups.map((group) => [group.key, group]));
  const mark = WORLD_COUNTRIES.find((item) => item.code === (hover ?? country));
  const coverage = mark ? byCountry.get(mark.code) : undefined;

  function zoom(factor: number) {
    setView((v) => {
      const next = Math.max(1, Math.min(4, v.zoom * factor));
      const anchor = WORLD_COUNTRIES.find((item) => item.code === country);
      const centerX = anchor?.x ?? v.x + width / v.zoom / 2;
      const centerY = anchor?.y ?? v.y + height / v.zoom / 2;
      return {
        zoom: next, x: bounded(centerX - width / next / 2, width - width / next),
        y: bounded(centerY - height / next / 2, height - height / next),
      };
    });
  }

  function start(event: PointerEvent<SVGSVGElement>) {
    suppressClick.current = false;
    if (view.zoom > 1 && event.button === 0) {
      drag.current = { origin: view, x: event.clientX, y: event.clientY, moved: false };
    }
  }

  function move(event: PointerEvent<SVGSVGElement>) {
    const data = drag.current;
    if (!data) return;
    const dx = event.clientX - data.x;
    const dy = event.clientY - data.y;
    if (!data.moved && Math.hypot(dx, dy) < 5) return;
    if (!data.moved) {
      data.moved = true;
      suppressClick.current = true;
      event.currentTarget.setPointerCapture(event.pointerId);
      setHover(undefined);
    }
    const rect = event.currentTarget.getBoundingClientRect();
    const z = data.origin.zoom;
    setView({
      zoom: z,
      x: bounded(data.origin.x - dx * width / z / rect.width, width - width / z),
      y: bounded(data.origin.y - dy * height / z / rect.height, height - height / z),
    });
  }

  function choose(code: string) {
    onSelect(country === code ? undefined : code);
  }

  return (
    <section className="card league-map-world" aria-label="Mapa mundial de ligas">
      <div className="league-world-top">
        <h2>Mapa mundial</h2>
        <div className="league-map-tools" aria-label="Controles do mapa">
          <button type="button" onClick={() => zoom(1 / 1.5)} aria-label="Afastar mapa" disabled={view.zoom <= 1}>−</button>
          <button type="button" onClick={() => zoom(1.5)} aria-label="Aproximar mapa" disabled={view.zoom >= 4}>+</button>
          <button type="button" onClick={() => setView(home)} disabled={view.zoom <= 1}>Restaurar</button>
        </div>
      </div>
      <div className="league-world-canvas">
        <svg viewBox={`${view.x} ${view.y} ${width / view.zoom} ${height / view.zoom}`} role="group"
          aria-label="Países. Use Tab e Enter para selecionar." style={{ touchAction: view.zoom > 1 ? "none" : "pan-y" }}
          onPointerDown={start} onPointerMove={move} onPointerUp={() => { drag.current = null; }}
          onPointerLeave={() => { if (!drag.current?.moved) drag.current = null; }}
          onPointerCancel={() => { drag.current = null; }}>
          {WORLD_COUNTRIES.map((item) => {
            const market = byCountry.get(item.code);
            const className = `league-map-country ${market ? market.loaded ? "has-data" : "pending" : ""}${country === item.code ? " is-selected" : ""}`;
            return <path key={item.code} d={item.d} className={className} vectorEffect="non-scaling-stroke"
              role={market ? "button" : undefined} tabIndex={market ? 0 : undefined}
              aria-label={market ? `${market.name}, ${market.loaded} competições com dados` : undefined}
              aria-hidden={market ? undefined : true} aria-pressed={market ? country === item.code : undefined}
              onPointerEnter={market ? () => { if (!drag.current?.moved) setHover(item.code); } : undefined}
              onPointerLeave={market ? () => setHover(undefined) : undefined}
              onFocus={market ? () => setHover(item.code) : undefined} onBlur={() => setHover(undefined)}
              onClick={market ? () => { if (!suppressClick.current) choose(item.code); } : undefined}
              onKeyDown={market ? (event) => {
                if (event.key === "Enter" || event.key === " ") { event.preventDefault(); choose(item.code); }
              } : undefined} />;
          })}
          {mark && coverage && <g pointerEvents="none" aria-hidden="true">
            <circle cx={mark.x} cy={mark.y} r={5 / view.zoom} fill="var(--accent)" stroke="#fff" strokeWidth={1.5 / view.zoom} />
          </g>}
        </svg>
        {coverage && <div className="league-map-tooltip" aria-hidden="true">{coverage.name} · {coverage.loaded ? `${coverage.loaded} com dados` : "Aguardando planilha"}</div>}
      </div>
      <ul className="league-map-legend" aria-label="Legenda">
        <li><i className="has-data" /> Com dados</li>
        {groups.some((group) => !group.loaded && !group.key.startsWith("extra:")) && <li><i className="pending" /> Aguardando planilha</li>}
        <li><i /> Sem cobertura</li><li><i className="is-selected" /> Selecionado</li>
        <li className="league-map-source"><a href="https://www.naturalearthdata.com/about/terms-of-use/" target="_blank" rel="noreferrer">Natural Earth</a></li>
      </ul>
    </section>
  );
}
