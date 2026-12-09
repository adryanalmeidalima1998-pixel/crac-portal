import Link from "next/link";
import { PageHead } from "@/components/ui";
import { mesLongo } from "@/lib/format";
import { exigirUsuario } from "@/server/auth";
import { resumoMeses } from "@/server/folha/consultas";

export const metadata = { title: "Relatórios" };

export default async function Relatorios() {
  await exigirUsuario();
  const meses = await resumoMeses();
  return (
    <>
      <PageHead titulo="Relatórios" kicker="Prontos para imprimir, salvar em PDF ou abrir no Excel" />
      <div className="grid grid-2">
        <div className="card stack">
          <h2>Folha e custos</h2>
          <p className="small muted">Custo por grupo, mês a mês, entradas, saldo e a conferência dos totais da planilha, com o escudo do clube.</p>
          {meses.length ? (
            <form className="stack" action="/relatorios/folha">
              <div className="form-row">
                <label>De<select name="de" defaultValue={meses[0].competencia}>{meses.map((m) => <option key={m.competencia} value={m.competencia}>{mesLongo(m.competencia)}</option>)}</select></label>
                <label>Até<select name="ate" defaultValue={meses[meses.length - 1].competencia}>{meses.map((m) => <option key={m.competencia} value={m.competencia}>{mesLongo(m.competencia)}</option>)}</select></label>
              </div>
              <div className="toolbar">
                <button className="btn">Abrir relatório</button>
                <a className="btn btn-ghost" href="/api/exportar/folha">Folha completa em Excel</a>
              </div>
            </form>
          ) : <p className="muted small">Importe a planilha do clube para liberar.</p>}
        </div>
        <div className="card stack">
          <h2>Lançamentos</h2>
          <p className="small muted">Todas as receitas e despesas lançadas, com filtros, em Excel.</p>
          <div className="toolbar"><Link className="btn btn-ghost" href="/lancamentos">Abrir lançamentos</Link><a className="btn btn-ghost" href="/api/exportar">Exportar tudo em Excel</a></div>
        </div>
      </div>
    </>
  );
}
