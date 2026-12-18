import { Acervo } from "@/components/acervo";
import Link from "next/link";
import { canImportScouting, listDatasets, readFilters, scoutContext, searchPlayers } from "../queries";
import { archetypeNames } from "../ml-queries";
import { fmtMetric, metricOf } from "../metrics";
import { POS_GROUPS, POS_GROUP_KEYS } from "../wyscout";
import { MetricOptions } from "../metric-options";
import { Empty, PageHead, PctBar, PlayerLink, ScoreBadge, contract, groupShort, money } from "../ui";

type SP = Record<string, string | string[] | undefined>;

export async function SearchView({ sp, preset }: { sp: SP; preset?: "jovens" }) {
  const ctx = await scoutContext();
  const [datasets, archetypes] = await Promise.all([listDatasets(ctx.tenant.id), archetypeNames(ctx.tenant.id)]);
  const f = readFilters(sp);
  const youth = preset === "jovens";
  if (youth) {
    f.ageMax ??= 20;
    f.source = sp.origem === "base" || sp.origem === "professional" ? sp.origem : undefined;
    f.includeUnagedYouth = true;
    f.eligibleOnly = false;
  }
  const touched = preset === "jovens" || Object.values(sp).some((v) => v !== undefined && v !== "");
  const { rows, more } = touched ? await searchPlayers(ctx.tenant.id, f) : { rows: [], more: false };
  const metric = f.metric ? metricOf(f.metric) : null;
  const val = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const action = preset === "jovens" ? "/scouting/jovens" : "/scouting/busca";

  return (
    <>
      <PageHead
        eyebrow={preset === "jovens" ? "Base de dados · Formação" : "Base de dados"}
        title={preset === "jovens" ? "Jovens Sub-20" : "Busca avançada"}
        sub={preset === "jovens"
          ? "Consulte competições de formação e jovens com minutos no profissional. Ajuste a idade ou filtre pela origem."
          : "Cruze liga, posição, idade, contrato, valor e desempenho. Percentis sempre contra atletas da mesma função na mesma liga."}
      >
        {canImportScouting(ctx.role) && <Link className="btn btn-ghost" href={youth ? "/scouting/importacoes?tipo=jovens" : "/scouting/importacoes"}>{youth ? "Importar jovens" : "Importar planilha"}</Link>}
      </PageHead>
      <form className="sc-filters sc-filters-wide" method="get" action={action}>
        <label className="sc-f-q">Nome ou clube<input name="q" defaultValue={val("q")} placeholder="Ex.: Londrina" /></label>
        <label>Liga
          <select name="liga" defaultValue={val("liga")}>
            <option value="">Todas</option>
            {datasets.map((d) => <option key={d.id} value={d.id}>{d.name} {d.season}</option>)}
          </select>
        </label>
        {youth && <label>Origem<select name="origem" defaultValue={val("origem")}><option value="">Todas</option><option value="base">Competições de formação</option><option value="professional">Competições profissionais</option></select></label>}
        <label>Posição
          <select name="grupo" defaultValue={val("grupo")}>
            <option value="">Todas</option>
            {POS_GROUP_KEYS.map((g) => <option key={g} value={g}>{POS_GROUPS[g].label}</option>)}
          </select>
        </label>
        <label>Idade<span className="sc-range"><input name="idade_min" type="number" min={14} max={45} defaultValue={val("idade_min")} placeholder="de" /><input name="idade_max" type="number" min={14} max={45} defaultValue={f.ageMax ?? ""} placeholder="até" /></span></label>
        <label>Minutos mín.<input name="minutos" type="number" min={0} defaultValue={val("minutos")} placeholder={youth ? "Sem mínimo" : "da liga"} /></label>
        <label>Pé
          <select name="pe" defaultValue={val("pe")}><option value="">Qualquer</option><option value="direito">Direito</option><option value="esquerdo">Esquerdo</option><option value="ambos">Ambidestro</option></select>
        </label>
        <label>Contrato até (ano)<input name="contrato" type="number" min={2024} max={2040} defaultValue={val("contrato")} placeholder="Ex.: 2026" /></label>
        <label>Valor máx. (€)<input name="valor_max" type="number" min={0} step={50000} defaultValue={val("valor_max")} placeholder="Sem limite" /></label>
        <label>Nacionalidade<input name="nac" defaultValue={val("nac")} placeholder="Ex.: Argentina" /></label>
        <label>Arquétipo (ML)
          <select name="arq" defaultValue={val("arq")}>
            <option value="">Qualquer</option>
            {POS_GROUP_KEYS.filter((g) => archetypes.some((a) => a.group === g)).map((g) => (
              <optgroup key={g} label={POS_GROUPS[g].label}>
                {[...new Set(archetypes.filter((a) => a.group === g).map((a) => a.label))].map((l) => <option key={l} value={l}>{l}</option>)}
              </optgroup>
            ))}
          </select>
        </label>
        <label>Destaque em<select name="metrica" defaultValue={val("metrica")}><MetricOptions /></select></label>
        <label>Percentil mín.<input name="pct_min" type="number" min={0} max={100} step={5} defaultValue={val("pct_min")} placeholder="0 a 100" /></label>
        <div className="sc-f-actions">
          <button className="btn" type="submit">Buscar</button>
          <Link className="btn btn-ghost" href={action}>Limpar</Link>
        </div>
      </form>

      {!datasets.length ? (
        <Empty title="Nenhuma planilha carregada ainda">{youth ? "Importe a planilha Sub-20 ou carregue uma competição com dados de idade." : "Carregue uma competição para habilitar a busca."}</Empty>
      ) : !touched ? (
        <Empty title="Monte o filtro e clique em Buscar">Dica: “Destaque em” + “Percentil mín. 80” mostra só quem está entre os 20% melhores da função naquela métrica.</Empty>
      ) : !rows.length ? (
        <Empty title="Nenhum atleta com esse filtro">{youth ? "Confira a origem, a liga e a idade selecionadas." : "Sem minutagem informada, vale a minutagem mínima de cada liga."}</Empty>
      ) : (
        <div className="card table-wrap sc-table">
          <Acervo><table>
            <thead>
              <tr>
                <th>Atleta</th><th>Liga</th><th>Pos</th><th className="num">Idade</th><th className="num">Min</th>
                {metric && <th className="num">{metric.label}</th>}{metric && <th>Percentil</th>}
                <th className="num hide-sm">Contrato</th><th className="num hide-sm">Valor</th><th className="num">Nota</th><th className="no-print" />
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p.id}>
                  <td><PlayerLink id={p.id} name={p.name} sub={`${p.team}${p.nationality ? ` · ${p.nationality}` : ""}`} />{p.archetype && <span className="sc-arch">{p.archetype}</span>}</td>
                  <td className="small">{p.league} <span className="muted">{p.season}</span></td>
                  <td><span className="chip">{groupShort(p.posGroup)}</span></td>
                  <td className="num">{p.age ?? "-"}</td>
                  <td className="num">{p.minutes.toLocaleString("pt-BR")}{p.minutes < p.minMin && <span className="sc-low" title="Abaixo da minutagem mínima da liga">!</span>}</td>
                  {metric && <td className="num"><b>{fmtMetric(metric, p.metrics[metric.key])}</b></td>}
                  {metric && <td><PctBar value={p.pct[metric.key]} /></td>}
                  <td className="num hide-sm">{contract(p.contractEnd)}</td>
                  <td className="num hide-sm">{money(p.marketValue)}</td>
                  <td className="num"><ScoreBadge value={p.score} /></td>
                  <td className="no-print"><Link className="small" href={`/scouting/comparar?ids=${p.id}`}>Comparar</Link></td>
                </tr>
              ))}
            </tbody>
          </table></Acervo>
          <p className="small muted" style={{ margin: "10px 4px 0" }}>{rows.length} atletas{more ? " (mostrando os 200 primeiros; refine o filtro)" : ""}. {metric ? `Ordenado pelo percentil em ${metric.label}.` : "Ordenado pela nota do perfil."}</p>
        </div>
      )}
    </>
  );
}
