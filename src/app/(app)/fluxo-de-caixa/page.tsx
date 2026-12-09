import { GraficoFluxo } from "@/components/graficos";
import { FiltroPeriodo, PageHead, uuidOuNull, Vazio } from "@/components/ui";
import { mesLongo, moeda } from "@/lib/format";
import { resolverPeriodo } from "@/lib/periodo";
import { exigirUsuario } from "@/server/auth";
import { centros, fluxo, intervaloDados } from "@/server/finance/painel";

export const metadata = { title: "Fluxo de caixa" };

export default async function Fluxo({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await exigirUsuario();
  const sp = await searchParams;
  const intervalo = await intervaloDados();
  if (!intervalo.qtd)
    return (<><PageHead titulo="Fluxo de caixa" kicker="Entradas e saídas, realizadas e previstas" /><Vazio titulo="Ainda não há lançamentos">O fluxo de caixa usa os lançamentos (contas pagas e a pagar). A folha mensal fica em Folha e custos.</Vazio></>);
  const p = resolverPeriodo(sp, intervalo);
  const f = { de: p.de, ate: p.ate, centro: uuidOuNull(sp.centro) };
  const [fx, lista] = await Promise.all([fluxo(f), centros()]);
  return (
    <>
      <PageHead titulo="Fluxo de caixa" kicker="Realizado até hoje e previsto pelo vencimento" />
      <FiltroPeriodo base="/fluxo-de-caixa" periodo={p.id} de={f.de} ate={f.ate} centro={f.centro} centros={lista} />
      <div className="card" style={{ marginBottom: 14 }}><GraficoFluxo dados={fx.meses} /></div>
      <div className="card table-wrap">
        <table>
          <thead><tr><th>Mês</th><th className="num">Entradas realizadas</th><th className="num">Entradas previstas</th><th className="num">Saídas realizadas</th><th className="num">Saídas previstas</th><th className="num">Resultado</th><th className="num">Saldo</th></tr></thead>
          <tbody>
            {!fx.porCentro && <tr><td colSpan={6} className="muted">Saldo inicial</td><td className="num">{moeda(fx.saldoInicial)}</td></tr>}
            {fx.meses.map((m) => (
              <tr key={m.mes}>
                <td>{mesLongo(m.mes)}</td><td className="num">{moeda(m.recReal)}</td><td className="num muted">{moeda(m.recPrev)}</td>
                <td className="num">{moeda(m.despReal)}</td><td className="num muted">{moeda(m.despPrev)}</td>
                <td className={`num ${m.liquido < 0 ? "neg" : "pos"}`}>{moeda(m.liquido)}</td><td className={`num ${m.saldo < 0 ? "neg" : ""}`}>{moeda(m.saldo)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
