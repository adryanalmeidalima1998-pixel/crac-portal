import { Acervo } from "@/components/acervo";
import { podeLegado } from "@/server/finance/escopo-legado";
import { redirect as redirecionarLegado } from "next/navigation";
import { SeletorTemporada } from "@/components/temporada-financeira";
import { temporadaFinanceira } from "@/server/finance/temporadas";
import { Imprimir } from "@/components/imprimir";
import { GRUPOS } from "@/lib/folha/planilha";
import { mesCurto, mesLongo, moeda } from "@/lib/format";
import { exigirUsuario } from "@/server/auth";
import { detalheMes, resumoMeses } from "@/server/folha/consultas";

export const metadata = { title: "Relatório da folha" };

export default async function RelatorioFolha({ searchParams }: { searchParams: Promise<{ de?: string; ate?: string; mes?: string; temporada?: string }> }) {
  const u = await exigirUsuario();
  if(!await podeLegado(u))redirecionarLegado("/financeiro/executivo");
  const sp = await searchParams;
  const temporada = await temporadaFinanceira(sp);
  const todos = await resumoMeses(temporada.ano);
  const de = sp.mes ?? sp.de ?? todos[0]?.competencia ?? "";
  const ate = sp.mes ?? sp.ate ?? todos[todos.length - 1]?.competencia ?? "";
  const meses = todos.filter((m) => m.competencia >= (de < ate ? de : ate) && m.competencia <= (de < ate ? ate : de));
  const liq = (m: (typeof meses)[number]) => m.bruto - m.descontos;
  const totalCusto = meses.reduce((a, m) => a + liq(m), 0);
  const totalEnt = meses.reduce((a, m) => a + m.entradas, 0);
  const um = meses.length === 1 ? await detalheMes(meses[0].competencia) : null;
  const titulo = meses.length === 1 ? mesLongo(meses[0].competencia) : meses.length ? `${mesLongo(meses[0].competencia)} a ${mesLongo(meses[meses.length - 1].competencia)}` : "Sem dados";
  const agora = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" }).format(new Date());
  return (
    <div style={{ maxWidth: 1240 }}>
      <SeletorTemporada base="/relatorios/folha" temporada={temporada} />
      <div className="toolbar no-print" style={{ marginBottom: 16 }}><Imprimir />{meses.length > 0 && <a className="btn btn-ghost" href={`/api/exportar/folha?de=${meses[0].competencia}&ate=${meses.at(-1)!.competencia}`}>Excel</a>}</div>
      <div className="card" style={{ padding: 28 }}>
        <div className="report-head">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/crac-escudo-256.png" alt="Escudo do CRAC" />
          <div>
            <h1>Relatório de folha e custos</h1>
            <p className="muted">Clube Recreativo e Atlético Catalano · {titulo}</p>
          </div>
        </div>

        <div className="report-section grid grid-4">
          <div><div className="kpi-label">Custo no período</div><div className="kpi-value" style={{ fontSize: "1.3rem" }}>{moeda(totalCusto)}</div></div>
          <div><div className="kpi-label">Entradas registradas</div><div className="kpi-value" style={{ fontSize: "1.3rem" }}>{moeda(totalEnt)}</div></div>
          <div><div className="kpi-label">Saldo</div><div className={`kpi-value ${totalEnt - totalCusto < 0 ? "neg" : "pos"}`} style={{ fontSize: "1.3rem" }}>{moeda(totalEnt - totalCusto)}</div></div>
          <div><div className="kpi-label">Média mensal</div><div className="kpi-value" style={{ fontSize: "1.3rem" }}>{moeda(meses.length ? totalCusto / meses.length : 0)}</div></div>
        </div>

        <div className="report-section">
          <h2>Custo por grupo e mês</h2>
          <div className="table-wrap"><Acervo><table style={{ fontSize: "0.8rem" }}>
            <thead><tr><th>Mês</th>{GRUPOS.map((g) => <th key={g} className="num">{g}</th>)}<th className="num">Descontos</th><th className="num">Custo líquido</th><th className="num">Entradas</th><th className="num">Saldo</th></tr></thead>
            <tbody>
              {meses.map((m) => (
                <tr key={m.competencia}>
                  <td>{mesCurto(m.competencia)}</td>
                  {GRUPOS.map((g) => <td key={g} className="num">{moeda(m.porGrupo[g] ?? 0)}</td>)}
                  <td className="num">{m.descontos ? moeda(m.descontos) : "-"}</td>
                  <td className="num">{moeda(liq(m))}</td>
                  <td className="num">{m.entradas ? moeda(m.entradas) : "-"}</td>
                  <td className={`num ${m.entradas - liq(m) < 0 ? "neg" : "pos"}`}>{moeda(m.entradas - liq(m))}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td>Total</td>
                {GRUPOS.map((g) => <td key={g} className="num">{moeda(meses.reduce((a, m) => a + (m.porGrupo[g] ?? 0), 0))}</td>)}
                <td className="num">{moeda(meses.reduce((a, m) => a + m.descontos, 0))}</td>
                <td className="num">{moeda(totalCusto)}</td><td className="num">{moeda(totalEnt)}</td><td className="num">{moeda(totalEnt - totalCusto)}</td>
              </tr>
            </tfoot>
          </table></Acervo></div>
        </div>

        {um && (
          <>
            {GRUPOS.map((g) => {
              const itens = um.itens.filter((i) => i.grupo === g);
              if (!itens.length) return null;
              return (
                <div key={g} className="report-section">
                  <h2>{g}</h2>
                  <Acervo><table>
                    <thead><tr><th>{g === "Elenco" ? "Posição" : "Função"}</th><th>Nome</th><th className="num">Remuneração</th><th className="num">Desconto</th><th className="num">A pagar</th></tr></thead>
                    <tbody>{itens.map((i) => <tr key={i.id}><td>{i.funcao ?? "-"}</td><td>{i.nome ?? "-"}</td><td className="num">{i.remuneracao !== null ? moeda(i.remuneracao) : "-"}</td><td className="num">{i.desconto ? moeda(i.desconto) : ""}</td><td className="num">{i.a_pagar !== null ? moeda(i.a_pagar) : ""}</td></tr>)}</tbody>
                    <tfoot><tr><td colSpan={2}>Total</td><td className="num">{moeda(itens.reduce((a, i) => a + (i.remuneracao ?? 0), 0))}</td><td className="num">{moeda(itens.reduce((a, i) => a + (i.desconto ?? 0), 0))}</td><td className="num">{moeda(itens.reduce((a, i) => a + (i.a_pagar ?? 0), 0))}</td></tr></tfoot>
                  </table></Acervo>
                </div>
              );
            })}
            {um.entradas.length > 0 && (
              <div className="report-section"><h2>Entradas</h2>
                <table><tbody>{um.entradas.map((e) => <tr key={e.linha}><td>{e.descricao}</td><td className="num">{moeda(e.valor)}</td></tr>)}</tbody></table>
              </div>
            )}
          </>
        )}

        {meses.some((m) => m.avisos.length) && (
          <div className="report-section">
            <h2>Ajustes feitos pelo portal na importação</h2>
            <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>
              {meses.flatMap((m) => m.avisos.map((a, i) => <li key={m.competencia + i}><b>{mesCurto(m.competencia)}:</b> {a}</li>))}
            </ul>
          </div>
        )}
        <div className="report-foot"><span>Portal de Gestão do CRAC</span><span>Gerado por {u.nome} em {agora}</span></div>
      </div>
    </div>
  );
}
