import { podeLegado } from "@/server/finance/escopo-legado";
import { redirect as redirecionarLegado } from "next/navigation";
import { SeletorTemporada } from "@/components/temporada-financeira";
import { temporadaFinanceira } from "@/server/finance/temporadas";
import Link from "next/link";
import { PageHead } from "@/components/ui";
import { mesLongo } from "@/lib/format";
import { exigirUsuario } from "@/server/auth";
import { nomesCadastro } from "@/server/finance/gerencial";
import { plano, resumoMeses } from "@/server/folha/consultas";

export const metadata = { title: "Relatórios" };

export default async function Relatorios({ searchParams }: { searchParams: Promise<{ temporada?: string; de?: string; ate?: string }> }) {
  if(!await podeLegado(await exigirUsuario()))redirecionarLegado("/financeiro/executivo");
  const temporada = await temporadaFinanceira(await searchParams);
  const { inicio, fim, periodo } = temporada;
  const [meses, pl, nomes] = await Promise.all([resumoMeses(temporada.ano), plano(temporada.ano), nomesCadastro()]);
  const ultimo = meses[meses.length - 1]?.competencia;
  const opcoes = meses.map((m) => <option key={m.competencia} value={m.competencia}>{mesLongo(m.competencia)}</option>);
  return (
    <>
      <PageHead titulo="Relatórios" kicker="PDFs prontos para a diretoria, com gráficos e indicadores, e exportações em Excel" />
      <SeletorTemporada base="/relatorios" temporada={temporada} />
      {!meses.length && <p className="alert" style={{ marginBottom: 14 }}>Os relatórios de folha ficam disponíveis após o primeiro lançamento ou importação desta temporada.</p>}
      <div className="card" style={{ marginBottom: 14 }}>
        <div className="card-head"><h2>Financeiro gerencial</h2><span className="card-note">Orçamento, origens dos valores e fluxo de caixa em Excel</span></div>
        <form className="toolbar" action="/api/financeiro/gerencial">
          <label>De<input type="date" name="de" required defaultValue={periodo.de} /></label>
          <label>Até<input type="date" name="ate" required defaultValue={periodo.ate} /></label>
          <label>Entidade<select name="entidade" defaultValue=""><option value="">Todas</option>{nomes.listas.entidades.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}</select></label>
          <label>Centro de custo<select name="centro" defaultValue=""><option value="">Todos</option>{nomes.listas.centros.map((c) => <option key={c.id} value={c.id}>{c.codigo ? `${c.codigo} · ${c.nome}` : c.nome}</option>)}</select></label>
          <button className="btn">Baixar Excel</button>
        </form>
        <p className="small muted" style={{ marginTop: 8 }}>Três abas: orçado x comprometido x realizado por mês, centro e natureza; cada valor com a origem (pedido, nota, título, baixa ou lançamento); e o fluxo de caixa previsto e realizado.</p>
      </div>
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
            <div className="toolbar"><a className="btn" href={`/api/pdf/planejamento?temporada=${temporada.ano}`} target="_blank" rel="noopener">Abrir PDF</a><a className="btn btn-ghost" href={`/api/pdf/planejamento?temporada=${temporada.ano}&baixar=1`}>Baixar</a></div>
          ) : <p className="muted small">O estudo da temporada ainda não foi importado.</p>}
        </div>
      </div>
      <div className="grid grid-2">
        <div className="card stack">
          <h2>Excel</h2>
          <p className="small muted">Resumo, detalhe e conferência da folha da temporada.</p>
          <div className="toolbar">
            {meses.length > 0 && <a className="btn btn-ghost" href={`/api/exportar/folha?de=${inicio.slice(0, 7)}&ate=${fim.slice(0, 7)}`}>Folha completa</a>}
            <a className="btn btn-ghost" href={`/api/exportar?de=${periodo.de}&ate=${periodo.ate}`}>Lançamentos</a>
          </div>
        </div>
        <div className="card stack">
          <h2>Para imprimir pelo navegador</h2>
          <p className="small muted">A versão em página do relatório da folha continua disponível.</p>
          {meses.length > 0 && <div className="toolbar"><Link className="btn btn-ghost" href={`/relatorios/folha?temporada=${temporada.ano}`}>Abrir versão em página</Link></div>}
        </div>
      </div>
    </>
  );
}
