import { Acervo } from "@/components/acervo";
import Link from "next/link";
import { notFound } from "next/navigation";
import { GraficoFluxo } from "@/components/graficos";
import { FiltroPeriodo, Kpi, PageHead, uuidOuNull } from "@/components/ui";
import { data, mesLongo, moeda } from "@/lib/format";
import { hojeBR, resolverPeriodo } from "@/lib/periodo";
import { exigirUsuario } from "@/server/auth";
import { fluxoCaixa, nomesCadastro, podeGerencial } from "@/server/finance/gerencial";

export const metadata = { title: "Fluxo de caixa" };

export default async function Fluxo({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const u = await exigirUsuario();
  if (!podeGerencial(u, "ver")) notFound();
  const sp = await searchParams;
  const hoje = hojeBR().iso;
  const p = resolverPeriodo(sp);
  const f = { de: p.de, ate: p.ate, centro: uuidOuNull(sp.centro), entidade: uuidOuNull(sp.entidade) };
  const [fx, nomes] = await Promise.all([fluxoCaixa(u, f, hoje), nomesCadastro()]);
  const centros = nomes.listas.centros.map((c) => ({ id: c.id, nome: c.codigo ? `${c.codigo} · ${c.nome}` : c.nome }));
  const tot = fx.meses.reduce((a, m) => ({ er: a.er + m.entradas_real, sr: a.sr + m.saidas_real, ep: a.ep + m.entradas_prev, sp: a.sp + m.saidas_prev }), { er: 0, sr: 0, ep: 0, sp: 0 });
  const atual = fx.meses.find((m) => m.mes === hoje.slice(0, 7));
  const grafico = fx.meses.map((m) => ({ mes: m.mes, recReal: m.entradas_real, despReal: m.saidas_real, recPrev: m.entradas_prev, despPrev: m.saidas_prev, saldo: m.saldo_projetado }));
  return (
    <>
      <PageHead titulo="Fluxo de caixa" kicker="Realizado pela data de pagamento ou recebimento; previsto pelo vencimento">
        <a className="btn btn-ghost" href={`/api/financeiro/gerencial?tipo=fluxo&de=${f.de}&ate=${f.ate}${f.centro ? `&centro=${f.centro}` : ""}`}>Exportar Excel</a>
      </PageHead>
      <FiltroPeriodo base="/fluxo-de-caixa" periodo={p.id} de={f.de} ate={f.ate} centro={f.centro} centros={centros} />
      <div className="grid grid-4" style={{ marginBottom: 14 }}>
        <Kpi label="Recebido no período" valor={moeda(tot.er)} foot={`A receber pelo vencimento: ${moeda(tot.ep)}`} cor="#147d53" />
        <Kpi label="Pago no período" valor={moeda(tot.sr)} foot={`A pagar pelo vencimento: ${moeda(tot.sp)}`} cor="#b42318" />
        <Kpi label="Vencido e não pago" valor={<span className={atual?.vencido_pagar ? "neg" : undefined}>{moeda(atual?.vencido_pagar ?? 0)}</span>} foot={`A receber vencido: ${moeda(atual?.vencido_receber ?? 0)} (somados no mês atual)`} cor="#986400" />
        <Kpi label="Compromissos sem data" valor={moeda(fx.semData.total)} foot="Pedidos a faturar e notas sem título: ainda sem vencimento" cor="#063b5c" />
      </div>
      <div className="card" style={{ marginBottom: 14 }}><GraficoFluxo dados={grafico} /></div>
      <div className="card table-wrap" style={{ marginBottom: 14 }}>
        <Acervo matriz><table>
          <thead><tr><th>Mês</th><th className="num">Entradas realizadas</th><th className="num">Entradas previstas</th><th className="num">Saídas realizadas</th><th className="num">Saídas previstas</th><th className="num">Saldo realizado</th><th className="num">Saldo projetado</th></tr></thead>
          <tbody>
            {fx.saldoInicial !== null && <tr><td colSpan={5} className="muted">Saldo no início do período (contas + realizado anterior)</td><td className="num">{moeda(fx.saldoInicial)}</td><td className="num">{moeda(fx.saldoInicial)}</td></tr>}
            {fx.meses.map((m) => (
              <tr key={m.mes}>
                <td>{mesLongo(m.mes)}{(m.vencido_pagar > 0 || m.vencido_receber > 0) && <div className="small muted">inclui vencidos em aberto</div>}</td>
                <td className="num">{moeda(m.entradas_real)}</td><td className="num muted">{moeda(m.entradas_prev)}</td>
                <td className="num">{moeda(m.saidas_real)}</td><td className="num muted">{moeda(m.saidas_prev)}</td>
                <td className={`num ${m.saldo_real < 0 ? "neg" : ""}`}>{moeda(m.saldo_real)}</td><td className={`num ${m.saldo_projetado < 0 ? "neg" : ""}`}><b>{moeda(m.saldo_projetado)}</b></td>
              </tr>
            ))}
          </tbody>
        </table></Acervo>
        {fx.saldoInicial===null && <p className="alert alert-info">{f.centro?"Filtro por centro: valores representam somente o movimento acumulado do centro.":"Saldo bancário inicial não confirmado para todo o escopo. As colunas de saldo e o gráfico representam apenas movimento acumulado, não disponibilidade bancária."}</p>}
      </div>
      {fx.semData.itens.length > 0 && (
        <div className="card table-wrap">
          <div className="card-head"><h2>Compromissos ainda sem vencimento</h2><span className="card-note">Entram no fluxo quando a nota gerar o título</span></div>
          <Acervo matriz><table>
            <thead><tr><th>Origem</th><th>Descrição</th><th>Competência</th><th className="num">Valor</th></tr></thead>
            <tbody>
              {fx.semData.itens.slice(0, 40).map((m, i) => (
                <tr key={`${m.origem_id}-${i}`}>
                  <td>{m.href ? <Link href={m.href}>{m.origem_numero}</Link> : m.origem_numero}</td>
                  <td className="ellipsis">{m.descricao}<div className="small muted">{nomes.centros.get(m.centro_custo_id ?? "") ?? "Sem centro"}</div></td>
                  <td>{data(m.competencia).slice(3)}</td><td className="num">{moeda(m.valor)}</td>
                </tr>
              ))}
            </tbody>
          </table></Acervo>
        </div>
      )}
      <p className="small muted" style={{ marginTop: 12 }}>Como ler: a compra aprovada aparece em “compromissos sem data”; quando a nota chega, vira título e entra no mês do vencimento; quando é paga, sai do previsto e entra no realizado do dia do pagamento. A mesma despesa nunca aparece em dois lugares.</p>
    </>
  );
}
