import { Acervo } from "@/components/acervo";
import { podeLegado } from "@/server/finance/escopo-legado";
import { redirect as redirecionarLegado } from "next/navigation";
import { SeletorTemporada } from "@/components/temporada-financeira";
import { temporadaFinanceira } from "@/server/finance/temporadas";
import Link from "next/link";
import { Barras, BarrasCor, GraficoRosca } from "@/components/graficos";
import { COR_GRUPO } from "@/lib/cores";
import { Kpi, PageHead, Vazio } from "@/components/ui";
import { normalizarPosicao, pedeAcao } from "@/lib/folha/indicadores";
import { mesCurto, mesLongo, moeda, pct } from "@/lib/format";
import { exigirUsuario, podeEditar } from "@/server/auth";
import { indicadoresFolha } from "@/server/folha/consultas";

export const metadata = { title: "Indicadores" };
type SP = Promise<Record<string, string | undefined>>;

const COR_PEND: Record<string, string> = {
  "Contrato a formalizar": "#0a7bb8", "Rescisão ou acordo": "#b42318", "Pagamento a acertar": "#986400", "Registro e vínculo": "#063b5c", "Anotação": "#a1a1aa",
};

export default async function Indicadores({ searchParams }: { searchParams: SP }) {
  const u = await exigirUsuario();
  if(!await podeLegado(u))redirecionarLegado("/financeiro/executivo");
  const sp = await searchParams;
  const temporada = await temporadaFinanceira(sp);
  const serie = await indicadoresFolha(temporada.ano);
  if (!serie.meses.length)
    return (
      <>
        <PageHead titulo="Indicadores" kicker="Folha, elenco e pendências" />
        <SeletorTemporada base="/indicadores" temporada={temporada} />
        <Vazio titulo="Ainda não há indicadores nesta temporada">
          {podeEditar(u) && <Link className="btn" href={`/folha?temporada=${temporada.ano}`}>Abrir folha e custos</Link>}
        </Vazio>
      </>
    );
  const m = serie.meses.find((x) => x.competencia === sp.mes) ?? serie.meses[serie.meses.length - 1];
  const e = m.elenco;
  const acoes = m.pendencias.filter((p) => pedeAcao(p.tipo));

  return (
    <>
      <PageHead titulo="Indicadores" kicker={`Folha, elenco e pendências · ${mesLongo(m.competencia)}`}>
        <form className="toolbar">
          <select name="mes" defaultValue={m.competencia} aria-label="Mês">
            {serie.meses.map((x) => <option key={x.competencia} value={x.competencia}>{mesLongo(x.competencia)}</option>)}
          </select>
          <button className="btn btn-ghost">Ver mês</button>
        </form>
        <a className="btn" href={`/api/pdf/mes?mes=${m.competencia}`} target="_blank" rel="noopener">PDF do mês</a>
      </PageHead>
      <SeletorTemporada base="/indicadores" temporada={temporada} />

      <div className="grid grid-4" style={{ marginBottom: 14 }}>
        <Kpi label="Custo líquido" valor={moeda(m.custo)} foot={m.variacaoPct === null ? "Primeiro mês" : `${m.variacaoPct > 0 ? "+" : ""}${pct(m.variacaoPct)} sobre o mês anterior`} cor="#d1495b" />
        <Kpi label="Cobertura pelas entradas" valor={m.entradas ? pct(m.cobertura) : "-"} foot={m.entradas ? `Saldo de ${moeda(m.saldo)}` : "Mês sem entradas na planilha"} cor="#0a7bb8" />
        <Kpi label="Pessoas na folha" valor={m.pessoas} foot={`${e.qtd} atletas · custo de pessoal ${moeda(m.pessoal)}`} cor="#5bb6e3" />
        <Kpi label="Pendências que pedem ação" valor={<span className={acoes.length ? "neg" : undefined}>{acoes.length}</span>} foot={`${m.pendencias.length} anotações na planilha`} cor="#986400" />
      </div>
      <div className="grid grid-4" style={{ marginBottom: 14 }}>
        <Kpi label="Salário médio do elenco" valor={moeda(e.media)} foot={`Mediana ${moeda(e.mediana)}`} cor="#063b5c" />
        <Kpi label="Peso dos 5 maiores" valor={pct(e.top5Pct)} foot={`${moeda(e.top5)} da folha do elenco`} cor="#f2c200" />
        <Kpi label="Parte variável" valor={pct(e.variavelPct)} foot="Assiduidade, postura e gratificação" cor="#147d53" />
        <Kpi label="Rescisões no mês" valor={moeda(m.rescisoes)} foot={`Antecipado: ${moeda(m.antecipacoes)}`} cor="#a1a1aa" />
      </div>

      <div className="grid grid-2" style={{ marginBottom: 14 }}>
        <div className="card">
          <div className="card-head"><h2>Custo por grupo</h2><span className="card-note">Bruto do mês</span></div>
          <GraficoRosca dados={m.porGrupo.map((g) => ({ nome: g.grupo, total: g.total }))} cores={m.porGrupo.map((g) => COR_GRUPO[g.grupo])} />
        </div>
        <div className="card">
          <div className="card-head"><h2>Variação mês a mês</h2><span className="card-note">Custo líquido</span></div>
          <BarrasCor dados={serie.meses.filter((x) => x.variacao !== null).map((x) => ({ nome: mesCurto(x.competencia), total: x.variacao!, cor: x.variacao! > 0 ? "#d1495b" : "#147d53" }))} />
        </div>
      </div>

      <div className="grid grid-2" style={{ marginBottom: 14 }}>
        <div className="card">
          <div className="card-head"><h2>Elenco por posição</h2><span className="card-note">Total do mês</span></div>
          <Barras dados={e.porPosicao.map((p) => ({ nome: `${p.posicao} (${p.qtd})`, total: p.total }))} cor="#0a7bb8" />
        </div>
        <div className="card">
          <div className="card-head"><h2>Faixas salariais</h2><span className="card-note">Atletas por faixa</span></div>
          <BarrasCor formato="qtd" dados={e.faixas.map((f) => ({ nome: f.faixa, total: f.qtd, cor: "#063b5c" }))} />
          <p className="small muted">{e.faixas.filter((f) => f.qtd).map((f) => `${f.faixa}: ${moeda(f.total)}`).join(" · ")}</p>
        </div>
      </div>

      <div className="grid grid-2" style={{ marginBottom: 14 }}>
        <div className="card">
          <div className="card-head"><h2>Composição da remuneração</h2><span className="card-note">Elenco, pelas colunas da planilha</span></div>
          <GraficoRosca dados={e.composicao.map((c) => ({ nome: c.componente, total: c.total }))} />
          <p className="small" style={{ marginTop: 10 }}>Fixo <b>{moeda(e.fixo)}</b> · variável <b>{moeda(e.variavel)}</b> ({pct(e.variavelPct)})</p>
        </div>
        <div className="card">
          <div className="card-head"><h2>Maiores salários</h2><span className="card-note">Posição e ordem na planilha</span></div>
          <Barras dados={e.maiores.map((x) => ({ nome: x.rotulo, total: x.valor }))} cor="#063b5c" />
        </div>
      </div>

      <div className="grid grid-3" style={{ marginBottom: 14 }}>
        <div className="card">
          <div className="card-head"><h2>Pendências por tipo</h2></div>
          {m.pendenciasPorTipo.length ? <BarrasCor formato="qtd" dados={m.pendenciasPorTipo.map((p) => ({ nome: p.tipo, total: p.qtd, cor: COR_PEND[p.tipo] }))} /> : <p className="muted small">Sem anotações neste mês.</p>}
        </div>
        <div className="card span-2">
          <div className="card-head"><h2>Outras despesas</h2><span className="card-note">Por tipo</span></div>
          {m.outrasPorTipo.length ? <Barras dados={m.outrasPorTipo.slice(0, 10).map((o) => ({ nome: o.tipo, total: o.total }))} cor="#a1a1aa" /> : <p className="muted small">Nada lançado neste mês.</p>}
        </div>
      </div>

      {acoes.length > 0 && (
        <div className="card table-wrap">
          <div className="card-head"><h2>O que pede ação</h2><Link className="small" href={`/folha?mes=${m.competencia}`}>Abrir a folha do mês</Link></div>
          <Acervo matriz><table>
            <thead><tr><th>Tipo</th><th>Grupo</th><th>Quem</th><th>Anotação</th></tr></thead>
            <tbody>
              {acoes.map((p, i) => (
                <tr key={i}>
                  <td className="pendencia-tipo" style={{ color: COR_PEND[p.tipo] }}>{p.tipo}</td>
                  <td className="small">{p.grupo}</td>
                  <td className="small">{p.quem || normalizarPosicao(null)}</td>
                  <td className="small">{p.nota}</td>
                </tr>
              ))}
            </tbody>
          </table></Acervo>
        </div>
      )}
    </>
  );
}
