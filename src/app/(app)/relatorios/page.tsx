import Link from "next/link";
import { PageHead } from "@/components/ui";
import { mesLongo } from "@/lib/format";
import { exigirUsuario } from "@/server/auth";
import { plano, resumoMeses } from "@/server/folha/consultas";

export const metadata = { title: "Relatórios" };

export default async function Relatorios() {
  await exigirUsuario();
  const [meses, pl] = await Promise.all([resumoMeses(), plano()]);
  const ultimo = meses[meses.length - 1]?.competencia;
  const opcoes = meses.map((m) => <option key={m.competencia} value={m.competencia}>{mesLongo(m.competencia)}</option>);
  return (
    <>
      <PageHead titulo="Relatórios" kicker="PDFs prontos para a diretoria, com gráficos e indicadores, e exportações em Excel" />
      {!meses.length && <p className="alert" style={{ marginBottom: 14 }}>Importe a planilha do clube para liberar os relatórios da folha.</p>}
      <div className="pdf-cards" style={{ marginBottom: 14 }}>
        <div className="card pdf-card">
          <h2>Executivo da folha</h2>
          <p className="small muted">Capa, resumo do período, custo por grupo x entradas, mês a mês, elenco, planejado x realizado, pendências e erros da planilha.</p>
          {meses.length > 0 && (
            <form className="stack" action="/api/pdf/executivo" target="_blank">
              <div className="form-row">
                <label>De<select name="de" defaultValue={meses[0].competencia}>{opcoes}</select></label>
                <label>Até<select name="ate" defaultValue={ultimo}>{opcoes}</select></label>
              </div>
              <div className="toolbar"><button className="btn">Abrir PDF</button><button className="btn btn-ghost" name="baixar" value="1">Baixar</button></div>
            </form>
          )}
        </div>
        <div className="card pdf-card">
          <h2>Folha do mês</h2>
          <p className="small muted">Números do mês, variação sobre o anterior por grupo, entradas, outras despesas, análise do elenco, pendências e a folha linha a linha.</p>
          {meses.length > 0 && (
            <form className="stack" action="/api/pdf/mes" target="_blank">
              <label>Mês<select name="mes" defaultValue={ultimo}>{opcoes}</select></label>
              <div className="toolbar"><button className="btn">Abrir PDF</button><button className="btn btn-ghost" name="baixar" value="1">Baixar</button></div>
            </form>
          )}
        </div>
        <div className="card pdf-card">
          <h2>Planejamento da temporada</h2>
          <p className="small muted">Custo mensal e da temporada com encargos, CLT x terceirização, função por função e premiação por jogo.</p>
          {pl.itens.length ? (
            <div className="toolbar"><a className="btn" href="/api/pdf/planejamento" target="_blank" rel="noopener">Abrir PDF</a><a className="btn btn-ghost" href="/api/pdf/planejamento?baixar=1">Baixar</a></div>
          ) : <p className="muted small">O estudo da temporada ainda não foi importado.</p>}
        </div>
      </div>
      <div className="grid grid-2">
        <div className="card stack">
          <h2>Excel</h2>
          <p className="small muted">A folha completa (resumo, linha a linha e conferência) e todos os lançamentos.</p>
          <div className="toolbar">
            {meses.length > 0 && <a className="btn btn-ghost" href="/api/exportar/folha">Folha completa</a>}
            <a className="btn btn-ghost" href="/api/exportar">Lançamentos</a>
          </div>
        </div>
        <div className="card stack">
          <h2>Para imprimir pelo navegador</h2>
          <p className="small muted">A versão em página do relatório da folha continua disponível.</p>
          {meses.length > 0 && <div className="toolbar"><Link className="btn btn-ghost" href="/relatorios/folha">Abrir versão em página</Link></div>}
        </div>
      </div>
    </>
  );
}
