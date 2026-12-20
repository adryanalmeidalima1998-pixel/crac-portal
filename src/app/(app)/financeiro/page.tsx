import { ResumoGoiano } from "@/components/resumo-goiano";
import { Acervo } from "@/components/acervo";
import { podeLegado } from "@/server/finance/escopo-legado";
import { redirect as redirecionarLegado } from "next/navigation";
import { SeletorTemporada } from "@/components/temporada-financeira";
import { temporadaFinanceira } from "@/server/finance/temporadas";
import { temOrcamento } from "@/server/finance/orcamento";
import Link from "next/link";
import { Barras, GraficoFolha, GraficoMensal, GraficoSaldo } from "@/components/graficos";
import { COR } from "@/lib/cores";
import { GRUPOS } from "@/lib/folha/planilha";
import { mesCurto, mesLongo } from "@/lib/format";
import { resumoMeses, type MesResumo } from "@/server/folha/consultas";
import { FiltroPeriodo, Kpi, PageHead, uuidOuNull } from "@/components/ui";
import { data, moeda, pct } from "@/lib/format";
import { exigirUsuario } from "@/server/auth";
import { movimentos, podeGerencial, totaisPorEstagio } from "@/server/finance/gerencial";
import { centros, fluxo, indicadores, maioresContrapartes, mensal, porCategoria, temLancamentos, vencimentos } from "@/server/finance/painel";

export const metadata = { title: "Painel" };
type SP = Promise<Record<string, string | undefined>>;

export default async function Painel({ searchParams }: { searchParams: SP }) {
  const u = await exigirUsuario();
  if(!await podeLegado(u))redirecionarLegado("/financeiro/executivo");
  const sp = await searchParams;
  const temporada = await temporadaFinanceira(sp);
  const p = temporada.periodo;
  const f = { de: p.de, ate: p.ate, centro: uuidOuNull(sp.centro) };
  const gerencial = podeGerencial(u, "ver");
  const atual = temporada.ano === temporada.atual;
  const [mesesDoAno, temDados, listaCentros, orcado] = await Promise.all([
    resumoMeses(temporada.ano), temLancamentos(f), centros(),
    gerencial && atual && temporada.ano!==2027 ? temOrcamento(u, temporada.inicio, temporada.fim) : null,
  ]);
  const meses = mesesDoAno.filter((m) => m.competencia >= f.de.slice(0, 7) && m.competencia <= f.ate.slice(0, 7));
  const header = (
    <>
      <PageHead titulo="Painel financeiro" kicker={atual ? "Visão geral da temporada de referência" : "Visão geral da temporada selecionada"}>
        <Link className="btn btn-ghost" href={`/relatorios?temporada=${temporada.ano}&de=${f.de}&ate=${f.ate}`}>Relatórios</Link>
      </PageHead>
      <SeletorTemporada base="/financeiro" temporada={temporada} />
      <ResumoGoiano usuario={u} ano={temporada.ano} />
      {orcado === false && <p className="alert">Sem valores distribuídos por centro de custo. <Link href={`/financeiro/orcamento?temporada=${temporada.ano}`}>Abrir orçamento</Link></p>}
      <FiltroPeriodo base="/financeiro" temporada={temporada.ano} periodo={p.id} de={f.de} ate={f.ate} centro={f.centro} centros={listaCentros} />
      {meses.length > 0 && <PainelFolha meses={meses} ano={temporada.ano} />}
      {gerencial && <Compromissos {...f} ano={temporada.ano} />}
    </>
  );
  if (!temDados) return (
    <>
      {header}
      <div className="card toolbar" style={{padding:16,justifyContent:"space-between",gap:12}}>
        <span><b>Caixa</b> · Sem movimentação no período e centro selecionados.</span>
        {atual && <Link className="btn btn-ghost" href="/lancamentos">Abrir lançamentos</Link>}
      </div>
      {atual && <OperacaoFinanceira f={f} />}
    </>
  );

  const [k, mensalCaixa, fx, despCat, recCat, fornecedores] = await Promise.all([
    indicadores(f), mensal(f, "caixa"), fluxo(f), porCategoria(f, "despesa", 10), porCategoria(f, "receita", 8),
    maioresContrapartes(f, "despesa", 8),
  ]);
  const resultado = k.recCaixa - k.despCaixa;
  const totalDesp = despCat.reduce((a, x) => a + x.total, 0);

  return (
    <>
      {header}
      <div className="grid grid-3" style={{ marginBottom: 14 }}>
        <Kpi label="Receitas recebidas" valor={moeda(k.recCaixa)} foot={`Competência no período: ${moeda(k.recComp)}`} cor={COR.receita} />
        <Kpi label="Despesas pagas" valor={moeda(k.despCaixa)} foot={`Competência no período: ${moeda(k.despComp)}`} cor={COR.despesa} />
        <Kpi
          label="Resultado do período"
          valor={<span className={resultado < 0 ? "neg" : "pos"}>{moeda(resultado)}</span>}
          foot={k.recCaixa ? `Margem de ${pct(resultado / k.recCaixa)} sobre o recebido` : "Recebido menos pago"}
          cor={resultado < 0 ? COR.despesa : "#147d53"}
        />
      </div>
      <div className="grid grid-3" style={{ marginBottom: 14 }}>
        <div className="card span-2">
          <div className="card-head"><h2>Receitas x despesas por mês</h2><span className="card-note">Pelo que foi efetivamente pago e recebido</span></div>
          <GraficoMensal dados={mensalCaixa} />
        </div>
        <div className="card">
          <div className="card-head"><h2>Saldo projetado</h2><span className="card-note">{f.centro ? "Movimento do centro de custo" : "Realizado + previsto"}</span></div>
          <GraficoSaldo dados={fx.meses} />
          <p className="small muted" style={{ marginTop: 8 }}>
            Fim do período: <b className={fx.meses.at(-1)?.saldo && fx.meses.at(-1)!.saldo < 0 ? "neg" : undefined}>{moeda(fx.meses.at(-1)?.saldo ?? 0)}</b>
          </p>
          <Link className="small" href={`/fluxo-de-caixa?de=${f.de}&ate=${f.ate}`}>Abrir fluxo de caixa</Link>
        </div>
      </div>

      <div className="grid grid-2" style={{ marginBottom: 14 }}>
        <div className="card">
          <div className="card-head"><h2>Para onde vai o dinheiro</h2><span className="card-note">Despesas por categoria (competência)</span></div>
          {despCat.length ? (
            <>
              <Barras dados={despCat} cor={COR.despesa} />
              <p className="small muted">As {despCat.length} maiores categorias somam {moeda(totalDesp)}.</p>
            </>
          ) : <p className="muted small">Sem despesas no período.</p>}
        </div>
        <div className="card">
          <div className="card-head"><h2>De onde vem o dinheiro</h2><span className="card-note">Receitas por categoria (competência)</span></div>
          {recCat.length ? <Barras dados={recCat} cor={COR.receita} /> : <p className="muted small">Sem receitas no período.</p>}
        </div>
      </div>

      <div className="card" style={{ marginBottom: 14 }}>
        <div className="card-head"><h2>Maiores fornecedores</h2></div>
        {fornecedores.length ? (
          <table>
            <tbody>
              {fornecedores.map((x) => (
                <tr key={x.nome}><td className="ellipsis">{x.nome}<div className="small muted">{x.qtd} lançamento(s)</div></td><td className="num">{moeda(x.total)}</td></tr>
              ))}
            </tbody>
          </table>
        ) : <p className="muted small">Nenhum fornecedor informado nos lançamentos do período.</p>}
      </div>
      {atual && <OperacaoFinanceira f={f} k={k} />}
    </>
  );
}

async function OperacaoFinanceira({ f, k }: { f: Parameters<typeof indicadores>[0]; k?: Awaited<ReturnType<typeof indicadores>> }) {
  const [hoje, pagar, receber] = await Promise.all([
    k ?? indicadores(f), vencimentos("despesa", { limite: 8, centro: f.centro }), vencimentos("receita", { limite: 6, centro: f.centro }),
  ]);
  if (!pagar.length && !receber.length && !hoje.saldo) return null;
  return (
    <section className="card" style={{ marginTop: 14 }}>
      <div className="card-head"><h2>Caixa e contas em aberto hoje</h2><span className="card-note">Posição operacional de todas as temporadas</span></div>
      <div className="grid grid-3" style={{ marginBottom: 14 }}>
        <Kpi label="Saldo em caixa hoje" valor={moeda(hoje.saldo)} cor="#18181b" />
        <Kpi label="A pagar em 30 dias" valor={moeda(hoje.pagar30)} foot={`${hoje.qtdPagarAtraso} em atraso · ${moeda(hoje.pagarAtraso)}`} cor={COR.despesa} />
        <Kpi label="A receber em 30 dias" valor={moeda(hoje.receber30)} foot={`${hoje.qtdReceberAtraso} em atraso · ${moeda(hoje.receberAtraso)}`} cor={COR.receita} />
      </div>
      <div className="card-head"><h2>Próximos pagamentos</h2><Link className="small" href="/contas-a-pagar">Ver todos</Link></div>
      <TabelaVenc itens={pagar} />
      {receber.length > 0 && (
        <>
          <div className="card-head" style={{ marginTop: 18 }}><h2>Próximos recebimentos</h2><Link className="small" href="/contas-a-receber">Ver todos</Link></div>
          <TabelaVenc itens={receber} />
        </>
      )}
    </section>
  );
}

function TabelaVenc({ itens }: { itens: Awaited<ReturnType<typeof vencimentos>> }) {
  if (!itens.length) return <p className="muted small">Nada em aberto.</p>;
  return (
    <div className="table-wrap">
      <Acervo matriz><table>
        <thead><tr><th>Vencimento</th><th>Descrição</th><th>Categoria</th><th className="num">Valor</th></tr></thead>
        <tbody>
          {itens.map((v) => (
            <tr key={v.id}>
              <td>
                {data(v.vencimento)}{" "}
                {v.dias < 0 ? <span className="badge badge-alerta">{-v.dias}d atraso</span> : v.dias <= 7 ? <span className="badge badge-atencao">{v.dias === 0 ? "hoje" : `${v.dias}d`}</span> : null}
              </td>
              <td className="ellipsis">{v.descricao}{v.contraparte && <div className="small muted">{v.contraparte}</div>}</td>
              <td className="small">{v.categoria ?? "-"}</td>
              <td className="num">{moeda(v.valor)}</td>
            </tr>
          ))}
        </tbody>
      </table></Acervo>
    </div>
  );
}

function PainelFolha({ meses, ano }: { meses: MesResumo[]; ano: number }) {
  const ult = meses[meses.length - 1];
  const liq = (m: MesResumo) => m.bruto - m.descontos;
  const totalCusto = meses.reduce((a, m) => a + liq(m), 0);
  const totalEntradas = meses.reduce((a, m) => a + m.entradas, 0);
  const media = totalCusto / meses.length;
  const comEntradas = meses.filter((m) => m.entradas > 0);
  const negativos = comEntradas.filter((m) => m.entradas - liq(m) < 0);
  const dados = meses.map((m) => ({ mes: m.competencia, entradas: m.entradas || null, ...Object.fromEntries(GRUPOS.map((g) => [g, m.porGrupo[g] ?? 0])) }));
  return (
    <>
      <div className="grid grid-4" style={{ marginBottom: 14 }}>
        <Kpi label={`Custo de ${mesLongo(ult.competencia)}`} valor={moeda(liq(ult))} foot={`${ult.pessoas} pessoas na folha`} cor={COR.receita} />
        <Kpi label="Custo médio mensal" valor={moeda(media)} foot={`${meses.length} meses com folha`} cor="#063b5c" />
        <Kpi label="Custo de pessoal no período" valor={moeda(totalCusto)} foot={`Entradas registradas: ${moeda(totalEntradas)}`} cor={COR.despesa} />
        <Kpi label="Meses no vermelho" valor={`${negativos.length} de ${comEntradas.length}`} foot={`Entre os meses com entradas na planilha (${meses.length - comEntradas.length} sem entradas)`} cor="#986400" />
      </div>
      <div className="stack" style={{ marginBottom: 14 }}>
        <div className="card">
          <div className="card-head"><h2>Custo de pessoal x entradas</h2><span className="card-note">Folha por grupo, mês a mês</span></div>
          <GraficoFolha dados={dados} />
        </div>
        <div className="card table-wrap">
          <div className="card-head"><h2>Mês a mês</h2><Link className="small" href={`/folha?temporada=${ano}`}>Abrir a folha</Link></div>
          <Acervo matriz><table>
            <thead><tr><th>Mês</th>{GRUPOS.map((g) => <th key={g} className="num">{g}</th>)}<th className="num">Custo líquido</th><th className="num">Entradas</th><th className="num">Saldo</th></tr></thead>
            <tbody>
              {meses.map((m) => {
                const saldo = m.entradas - liq(m);
                return (
                  <tr key={m.competencia}>
                    <td><Link href={`/folha?mes=${m.competencia}`}>{mesCurto(m.competencia)}</Link></td>
                    {GRUPOS.map((g) => <td key={g} className="num">{moeda(m.porGrupo[g] ?? 0)}</td>)}
                    <td className="num"><b>{moeda(liq(m))}</b></td>
                    <td className="num">{m.entradas ? moeda(m.entradas) : "-"}</td>
                    <td className={`num ${m.entradas ? (saldo < 0 ? "neg" : "pos") : "muted"}`}>{m.entradas ? moeda(saldo) : "sem entradas"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table></Acervo>
        </div>
      </div>
    </>
  );
}

/** Compromissos em aberto pela competência selecionada. */
async function Compromissos({ de, ate, centro, ano }: { de: string; ate: string; centro: string | null; ano: number }) {
  const inicio = `${de.slice(0, 7)}-01`, fim = `${ate.slice(0, 7)}-01`;
  const t = totaisPorEstagio((await movimentos()).filter((m) =>
    m.competencia >= inicio && m.competencia <= fim && (!centro || m.centro_custo_id === centro),
  ));
  const v = (k: string) => t[k] ?? 0;
  if (!Object.keys(t).length) return null;
  return (
    <div className="card" style={{ marginBottom: 14 }}>
      <div className="card-head"><h2>Compromissos em aberto</h2><span className="card-note">Cada valor em um estágio só: pedido, nota, título</span></div>
      <div className="grid grid-4">
        <Kpi label="Pedidos a faturar" valor={moeda(v("despesa:pedido") + v("despesa:sem_titulo"))} foot={v("despesa:sem_titulo") ? `Inclui ${moeda(v("despesa:sem_titulo"))} em notas sem título` : "Compras aprovadas sem nota"} cor="#063b5c" />
        <Kpi label="Títulos a pagar" valor={moeda(v("despesa:titulo_aberto"))} foot={`Previstos da planilha: ${moeda(v("despesa:previsto"))}`} cor={COR.despesa} />
        <Kpi label="Títulos a receber" valor={moeda(v("receita:titulo_aberto"))} foot={`Previstos da planilha: ${moeda(v("receita:previsto"))}`} cor={COR.receita} />
        <Kpi label="Orçamento" valor={<Link href={`/financeiro/orcamento?temporada=${ano}&de=${de}&ate=${ate}`}>Ver por centro</Link>} foot={<><Link href="/fluxo-de-caixa">Fluxo de caixa</Link> · <Link href="/financeiro/conciliacao">Conciliação</Link></>} cor="#18181b" />
      </div>
    </div>
  );
}
