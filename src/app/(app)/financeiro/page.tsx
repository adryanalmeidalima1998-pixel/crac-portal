import Link from "next/link";
import { Barras, GraficoFolha, GraficoMensal, GraficoSaldo } from "@/components/graficos";
import { COR } from "@/lib/cores";
import { GRUPOS } from "@/lib/folha/planilha";
import { mesCurto, mesLongo } from "@/lib/format";
import { resumoMeses, type MesResumo } from "@/server/folha/consultas";
import { FiltroPeriodo, Kpi, PageHead, uuidOuNull, Vazio } from "@/components/ui";
import { data, moeda, pct } from "@/lib/format";
import { resolverPeriodo } from "@/lib/periodo";
import { exigirUsuario, podeEditar } from "@/server/auth";
import { movimentos, podeGerencial, totaisPorEstagio } from "@/server/finance/gerencial";
import { centros, fluxo, indicadores, intervaloDados, maioresContrapartes, mensal, porCategoria, vencimentos } from "@/server/finance/painel";

export const metadata = { title: "Painel" };
type SP = Promise<Record<string, string | undefined>>;

export default async function Painel({ searchParams }: { searchParams: SP }) {
  const u = await exigirUsuario();
  const sp = await searchParams;
  const [intervalo, meses] = await Promise.all([intervaloDados(), resumoMeses()]);
  if (!intervalo.qtd && !meses.length)
    return (
      <>
        <PageHead titulo="Painel financeiro" kicker="Visão geral do clube" />
        <Vazio titulo="Ainda não há dados">
          <p>O painel se monta sozinho a partir das planilhas do financeiro.</p>
          {podeEditar(u) && <Link className="btn" href="/importar">Importar a primeira planilha</Link>}
        </Vazio>
      </>
    );
  if (!intervalo.qtd)
    return (
      <>
        <PageHead titulo="Painel financeiro" kicker="Visão geral do clube">
          <Link className="btn btn-ghost" href="/relatorios">Relatórios</Link>
        </PageHead>
        {podeGerencial(u, "ver") && <Compromissos />}
        <PainelFolha meses={meses} />
      </>
    );

  const p = resolverPeriodo(sp, intervalo);
  const f = { de: p.de, ate: p.ate, centro: uuidOuNull(sp.centro) };
  const [k, mensalCaixa, fx, despCat, recCat, fornecedores, pagar, receber, listaCentros] = await Promise.all([
    indicadores(f), mensal(f, "caixa"), fluxo(f), porCategoria(f, "despesa", 10), porCategoria(f, "receita", 8),
    maioresContrapartes(f, "despesa", 8), vencimentos("despesa", { limite: 8, centro: f.centro }), vencimentos("receita", { limite: 6, centro: f.centro }), centros(),
  ]);
  const resultado = k.recCaixa - k.despCaixa;
  const totalDesp = despCat.reduce((a, x) => a + x.total, 0);

  return (
    <>
      <PageHead titulo="Painel financeiro" kicker="Visão geral do clube">
        <Link className="btn btn-ghost" href={`/relatorios?de=${f.de}&ate=${f.ate}`}>Gerar relatório</Link>
      </PageHead>
      {podeGerencial(u, "ver") && <Compromissos />}
      {meses.length > 0 && <PainelFolha meses={meses} />}
      {meses.length > 0 && <h2 style={{ margin: "26px 0 12px", fontSize: "0.9rem", fontWeight: 900, textTransform: "uppercase", letterSpacing: "0.08em" }}>Contas e lançamentos</h2>}
      <FiltroPeriodo base="/financeiro" periodo={p.id} de={f.de} ate={f.ate} centro={f.centro} centros={listaCentros} />

      {(k.qtdPagarAtraso > 0 || k.qtdReceberAtraso > 0) && (
        <p className="alert alert-error" style={{ marginBottom: 14 }}>
          Em atraso: {k.qtdPagarAtraso > 0 && <><b>{k.qtdPagarAtraso}</b> conta(s) a pagar ({moeda(k.pagarAtraso)})</>}
          {k.qtdPagarAtraso > 0 && k.qtdReceberAtraso > 0 && " e "}
          {k.qtdReceberAtraso > 0 && <><b>{k.qtdReceberAtraso}</b> a receber ({moeda(k.receberAtraso)})</>}.{" "}
          <Link href="/contas-a-pagar?situacao=atrasadas">Ver detalhes</Link>
        </p>
      )}

      <div className="grid grid-4" style={{ marginBottom: 14 }}>
        <Kpi label="Saldo em caixa hoje" valor={<span className={k.saldo < 0 ? "neg" : undefined}>{moeda(k.saldo)}</span>} foot="Saldos iniciais das contas + tudo que já foi pago e recebido" cor="#18181b" />
        <Kpi label="Receitas recebidas" valor={moeda(k.recCaixa)} foot={`Competência no período: ${moeda(k.recComp)}`} cor={COR.receita} />
        <Kpi label="Despesas pagas" valor={moeda(k.despCaixa)} foot={`Competência no período: ${moeda(k.despComp)}`} cor={COR.despesa} />
        <Kpi
          label="Resultado do período"
          valor={<span className={resultado < 0 ? "neg" : "pos"}>{moeda(resultado)}</span>}
          foot={k.recCaixa ? `Margem de ${pct(resultado / k.recCaixa)} sobre o recebido` : "Recebido menos pago"}
          cor={resultado < 0 ? COR.despesa : "#147d53"}
        />
      </div>
      <div className="grid grid-4" style={{ marginBottom: 14 }}>
        <Kpi label="A pagar em 30 dias" valor={moeda(k.pagar30)} cor="#986400" />
        <Kpi label="A receber em 30 dias" valor={moeda(k.receber30)} cor={COR.receita} />
        <Kpi label="Pagamentos em atraso" valor={<span className={k.pagarAtraso ? "neg" : undefined}>{moeda(k.pagarAtraso)}</span>} foot={`${k.qtdPagarAtraso} lançamento(s)`} cor={COR.despesa} />
        <Kpi label="Recebimentos em atraso" valor={moeda(k.receberAtraso)} foot={`${k.qtdReceberAtraso} lançamento(s)`} cor="#986400" />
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

      <div className="grid grid-3">
        <div className="card span-2">
          <div className="card-head"><h2>Próximos pagamentos</h2><Link className="small" href="/contas-a-pagar">Ver todos</Link></div>
          <TabelaVenc itens={pagar} />
          {receber.length > 0 && (
            <>
              <div className="card-head" style={{ marginTop: 18 }}><h2>Próximos recebimentos</h2><Link className="small" href="/contas-a-receber">Ver todos</Link></div>
              <TabelaVenc itens={receber} />
            </>
          )}
        </div>
        <div className="card">
          <div className="card-head"><h2>Maiores fornecedores</h2></div>
          {fornecedores.length ? (
            <table>
              <tbody>
                {fornecedores.map((x) => (
                  <tr key={x.nome}><td className="ellipsis">{x.nome}<div className="small muted">{x.qtd} lançamento(s)</div></td><td className="num">{moeda(x.total)}</td></tr>
                ))}
              </tbody>
            </table>
          ) : <p className="muted small">As planilhas ainda não trazem o fornecedor.</p>}
        </div>
      </div>
    </>
  );
}

function TabelaVenc({ itens }: { itens: Awaited<ReturnType<typeof vencimentos>> }) {
  if (!itens.length) return <p className="muted small">Nada em aberto.</p>;
  return (
    <div className="table-wrap">
      <table>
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
      </table>
    </div>
  );
}

function PainelFolha({ meses }: { meses: MesResumo[] }) {
  const ult = meses[meses.length - 1];
  const liq = (m: MesResumo) => m.bruto - m.descontos;
  const totalCusto = meses.reduce((a, m) => a + liq(m), 0);
  const totalEntradas = meses.reduce((a, m) => a + m.entradas, 0);
  const media = totalCusto / meses.length;
  const comEntradas = meses.filter((m) => m.entradas > 0);
  const negativos = comEntradas.filter((m) => m.entradas - liq(m) < 0);
  const dados = meses.map((m) => ({ mes: m.competencia, entradas: m.entradas || null, ...Object.fromEntries(GRUPOS.map((g) => [g, m.porGrupo[g] ?? 0])) }));
  const ano = ult.competencia.slice(0, 4);
  return (
    <>
      <div className="grid grid-4" style={{ marginBottom: 14 }}>
        <Kpi label={`Custo de ${mesLongo(ult.competencia)}`} valor={moeda(liq(ult))} foot={`${ult.pessoas} pessoas na folha`} cor={COR.receita} />
        <Kpi label="Custo médio mensal" valor={moeda(media)} foot={`${meses.length} meses importados`} cor="#063b5c" />
        <Kpi label={`Custo acumulado ${ano}`} valor={moeda(totalCusto)} foot={`Entradas registradas: ${moeda(totalEntradas)}`} cor={COR.despesa} />
        <Kpi label="Meses no vermelho" valor={`${negativos.length} de ${comEntradas.length}`} foot={`Entre os meses com entradas na planilha (${meses.length - comEntradas.length} sem entradas)`} cor="#986400" />
      </div>
      <div className="stack" style={{ marginBottom: 14 }}>
        <div className="card">
          <div className="card-head"><h2>Custo de pessoal x entradas</h2><span className="card-note">Folha por grupo, mês a mês</span></div>
          <GraficoFolha dados={dados} />
        </div>
        <div className="card table-wrap">
          <div className="card-head"><h2>Mês a mês</h2><Link className="small" href="/folha">Abrir a folha</Link></div>
          <table>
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
          </table>
        </div>
      </div>
    </>
  );
}

/** Situação de hoje de tudo o que está comprometido, por estágio (pedido, nota, título), sem duplicar. */
async function Compromissos() {
  const t = totaisPorEstagio(await movimentos());
  const v = (k: string) => t[k] ?? 0;
  if (!Object.keys(t).length) return null;
  return (
    <div className="card" style={{ marginBottom: 14 }}>
      <div className="card-head"><h2>Compromissos em aberto</h2><span className="card-note">Cada valor em um estágio só: pedido, nota, título</span></div>
      <div className="grid grid-4">
        <Kpi label="Pedidos a faturar" valor={moeda(v("despesa:pedido") + v("despesa:sem_titulo"))} foot={v("despesa:sem_titulo") ? `Inclui ${moeda(v("despesa:sem_titulo"))} em notas sem título` : "Compras aprovadas sem nota"} cor="#063b5c" />
        <Kpi label="Títulos a pagar" valor={moeda(v("despesa:titulo_aberto"))} foot={`Previstos da planilha: ${moeda(v("despesa:previsto"))}`} cor={COR.despesa} />
        <Kpi label="Títulos a receber" valor={moeda(v("receita:titulo_aberto"))} foot={`Previstos da planilha: ${moeda(v("receita:previsto"))}`} cor={COR.receita} />
        <Kpi label="Orçamento" valor={<Link href="/financeiro/orcamento">Ver por centro</Link>} foot={<><Link href="/fluxo-de-caixa">Fluxo de caixa</Link> · <Link href="/financeiro/conciliacao">Conciliação</Link></>} cor="#18181b" />
      </div>
    </div>
  );
}
