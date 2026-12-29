import { Acervo } from "@/components/acervo";
import { atletasRefeicoesDia } from "@/server/futebol/participacoes";
import { PorcoesAtletas } from "@/components/participacao-atletas";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead, Vazio } from "@/components/ui";
import { AbastecerForm, FormAcao, ProducaoForm } from "@/components/nutricao-forms";
import { data, moeda } from "@/lib/format";
import { hojeBR } from "@/lib/periodo";
import { permite, podeArea } from "@/lib/permissoes";
import { PUBLICOS, REFEICOES } from "@/lib/nutricao/regras";
import { exigirArea } from "@/server/auth";
import { lotacaoUnidades } from "@/server/alojamento";
import { podeOcupacaoAgregada } from "@/lib/rh";
import { historicoDoDia, operacaoDoDia } from "@/server/nutricao/cardapios";

export const metadata = { title: "Cozinha e Refeitório" };
const q = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 3 });
const somar = (iso: string, n: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const SIT: Record<string, { nome: string; badge: string }> = {
  ok: { nome: "Na cozinha", badge: "badge-ok" }, transferir: { nome: "Transferir", badge: "badge-info" }, comprar: { nome: "Comprar", badge: "badge-alerta" },
  aguardando_compra: { nome: "Em compra", badge: "badge-atencao" },
};
const OK: Record<string, string> = { abastecer: "Transferência registrada: saída no almoxarifado e entrada na cozinha.", requisitar: "Requisição aberta no fluxo de Compras.", confirmar: "Preparo confirmado: baixa na cozinha pelo consumo real.", estornar: "Confirmação estornada: o saldo voltou para a cozinha." };
const ACAO: Record<string, string> = { transferir: "Transferiu do almoxarifado", requisitar: "Abriu requisição", confirmar: "Confirmou o preparo", estornar: "Estornou a confirmação" };

/** Operação do dia: refeições publicadas, porções, ingredientes, saldo por local, abastecimento, consumo, sobras e perdas. */
export default async function Cozinha({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const u = await exigirArea("nutricao");
  if (!permite(u.perfil, "nut.nutricao", "ver")) notFound();
  const sp = await searchParams;
  const h = hojeBR().iso;
  const dia = sp.data && /^\d{4}-\d{2}-\d{2}$/.test(sp.data) ? sp.data : h;
  const [op, hist, alojamento] = await Promise.all([operacaoDoDia(u, dia), historicoDoDia(dia), podeOcupacaoAgregada(u.perfil)?lotacaoUnidades(u,dia).catch(()=>null):Promise.resolve(null)]);
  const p = op.parametros;
  const transf = op.abastecimento.filter((a) => a.transferir > 0);
  const compra = op.abastecimento.filter((a) => a.comprar > 0);
  const veCompras = podeArea(u.perfil, "compras");
  const atletasPorcoes=op.pode_produzir?await atletasRefeicoesDia(u,dia):[];
  return (
    <>
      <PageHead titulo="Cozinha e Refeitório" kicker={`Operação de ${data(dia)}${dia === h ? " (hoje)" : ""} · ${p.cozinha ?? "cozinha não configurada"}`}>
        <Link className="btn btn-ghost" href={`/nutricao/cozinha?data=${somar(dia, -1)}`}>Dia anterior</Link>
        <Link className="btn btn-ghost" href={`/nutricao/cozinha?data=${somar(dia, 1)}`}>Próximo dia</Link>
      {(permite(u.perfil,"nut.nutricao","producao") || permite(u.perfil,"nut.nutricao","individual")) && <Link className="btn btn-ghost" href="/nutricao/semana">Refeições do elenco</Link>}
        {permite(u.perfil,"nut.nutricao","producao") && <Link className="btn btn-primary" href="/nutricao/previsao">Calcular insumos</Link>}
      </PageHead>
      {alojamento!==null&&<section className="card" style={{marginBottom:14}}><div className="card-head"><h2>Previsão de ocupação do alojamento</h2><span className="card-note">Totais por unidade · sem nomes ou documentos</span></div>{alojamento.length?<><p><strong>{alojamento.reduce((n,x)=>n+x.ocupados,0)}</strong> moradores registrados para a data de referência.</p><p className="small muted">{alojamento.map(x=>x.unidade+": "+x.ocupados).join(" · ")}. Use como apoio às porções; atletas externos, funcionários e delegações devem ser confirmados separadamente.</p></>:<p className="small muted">Nenhuma unidade de alojamento cadastrada.</p>}</section>}
      {sp.ok && OK[sp.ok] && <p className={`alert ${sp.repetido ? "alert-info" : "alert-success"}`} role="status" style={{ marginBottom: 14 }}>
        {sp.repetido ? "Essa confirmação já tinha sido registrada. Nada foi baixado de novo." : OK[sp.ok]}{sp.req ? ` ${sp.req}.` : ""}{sp.erro_envio ? ` Ficou como rascunho: ${sp.erro_envio}` : ""}</p>}
      {!p.centro_custo_id && <p className="alert alert-info" style={{ marginBottom: 14 }}>Falta o centro de custo da alimentação (Nutrição &gt; Locais e centro de custo): sem ele não dá para confirmar o preparo nem pedir insumos.</p>}

      {op.refeicoes.length === 0 ? <Vazio titulo="Nenhum cardápio publicado para este dia"><p className="small">A nutrição publica o cardápio; ele aparece aqui para a cozinha.</p></Vazio> : (
        <>
          <div className="card stack table-wrap" style={{ marginBottom: 14 }}>
            <div className="card-head"><h2>Abastecimento</h2><span className="card-note">saldo da cozinha, depois almoxarifado, e compra só do que faltar</span></div>
            {op.abastecimento.length ? (
              <Acervo><table>
                <thead><tr><th>Item</th><th className="num">Necessidade</th><th className="num">{p.cozinha ?? "Cozinha"}</th><th className="num">{p.almoxarifado ?? "Almoxarifado"}</th><th className="num">Transferir</th><th className="num">Em compra</th><th className="num">Comprar</th><th>Situação</th></tr></thead>
                <tbody>{op.abastecimento.map((a) => (
                  <tr key={a.item_id}>
                    <td>{a.descricao} <span className="small muted">{a.codigo}</span></td>
                    <td className="num">{q(a.necessidade)} {a.unidade}</td><td className="num">{q(a.cozinha)}</td><td className="num">{q(a.almoxarifado)}</td>
                    <td className="num">{a.transferir ? <strong>{q(a.transferir)}</strong> : "-"}</td><td className="num">{a.em_compra ? q(a.em_compra) : "-"}</td>
                    <td className="num">{a.comprar ? <strong className="neg">{q(a.comprar)}</strong> : "-"}</td>
                    <td><span className={`badge ${SIT[a.situacao].badge}`}>{SIT[a.situacao].nome}</span></td>
                  </tr>
                ))}</tbody>
              </table></Acervo>
            ) : <p className="small muted">Todas as refeições do dia já tiveram o preparo confirmado.</p>}
            {op.pode_produzir && transf.length > 0 && <AbastecerForm dia={dia} itens={transf} />}
            {op.pode_produzir && compra.length > 0 && (
              <FormAcao tipo="cozinha" campos={{ acao: "requisitar", dia }} chave rotulo={`Pedir compra do que falta (${compra.length} item(ns))`}>
                <p className="small">Abre uma requisição em Compras só com: {compra.map((c) => `${c.descricao} ${q(c.comprar)} ${c.unidade}`).join(", ")}. Centro de custo: {p.centro ?? "não definido"}.</p>
              </FormAcao>
            )}
            {op.requisicoes.length > 0 && <p className="small">Requisições do dia: {op.requisicoes.map((r, n) => <span key={r.id}>{n ? ", " : ""}{veCompras ? <Link href={`/compras/requisicoes/${r.id}`}>{r.numero}</Link> : r.numero} ({r.status.replace("_", " ")})</span>)}</p>}
          </div>

          {op.refeicoes.map((r) => (
            <div key={r.id} className="card stack" style={{ marginBottom: 14 }}>
              <div className="card-head"><h2>{REFEICOES[r.tipo]}{r.horario ? ` · ${r.horario}` : ""} <span className="small muted">{PUBLICOS[r.publico]}</span></h2>
                <span className="card-note">{r.porcoes_previstas} previstas{r.producao ? ` · ${r.producao.porcoes_servidas} servidas` : ""}</span></div>
              {r.producao ? (
                <>
                  <p className="small"><span className="badge badge-ok">Confirmado</span> por {r.producao.confirmado_por} em {r.producao.confirmado_em}.
                    {" "}Sobra: {r.producao.sobra_porcoes} porção(ões){r.producao.sobra_destino ? ` (${r.producao.sobra_destino})` : ""} · comida pronta descartada: {q(r.producao.descarte_kg)} kg
                    {r.producao.observacao ? ` · ${r.producao.observacao}` : ""}</p>
                  <div className="table-wrap"><Acervo><table>
                    <thead><tr><th>Ingrediente</th><th className="num">Previsto</th><th className="num">Consumo real</th><th className="num">Perda de insumo</th><th className="num">Diferença</th><th className="num">Custo</th></tr></thead>
                    <tbody>{r.itens_producao.map((i) => (
                      <tr key={i.item_id}><td>{i.descricao}</td><td className="num">{q(i.previsto)} {i.unidade}</td><td className="num">{q(i.consumo)}</td><td className="num">{i.perda ? q(i.perda) : "-"}</td>
                        <td className={`num ${i.consumo + i.perda > i.previsto ? "neg" : ""}`}>{q(Math.round((i.consumo + i.perda - i.previsto) * 1000) / 1000)}</td><td className="num">{i.custo != null ? moeda(i.custo) : "-"}</td></tr>
                    ))}</tbody>
                  </table></Acervo></div>
                  {op.pode_produzir&&atletasPorcoes.length>0&&["profissional","geral"].includes(r.publico)&&<PorcoesAtletas id={r.producao.id} atletas={atletasPorcoes} servidas={r.producao.porcoes_servidas}/>}
                  {op.pode_estornar && <details><summary className="btn btn-sm btn-ghost">Estornar confirmação</summary>
                    <div style={{ marginTop: 8 }}><FormAcao tipo="cozinha" campos={{ acao: "estornar", dia, producao_id: r.producao.id }} chave perigo rotulo="Estornar e devolver o saldo">
                      <input name="motivo" required minLength={5} maxLength={500} placeholder="Motivo do estorno" aria-label="Motivo do estorno" /></FormAcao></div></details>}
                </>
              ) : op.pode_produzir && dia <= h ? (
                <ProducaoForm dia={dia} refeicaoId={r.id} porcoes={r.porcoes_previstas} ingredientes={r.ingredientes} />
              ) : (
                <div className="table-wrap"><table><tbody>{r.ingredientes.map((i) => <tr key={i.item_id}><td>{i.descricao}</td><td className="num">{q(i.previsto)} {i.unidade}</td><td className="num small muted">cozinha {q(i.cozinha)}</td></tr>)}</tbody></table>
                  {dia > h && <p className="small muted">O preparo é confirmado no dia da refeição.</p>}</div>
              )}
            </div>
          ))}
        </>
      )}

      {hist.length > 0 && <div className="card"><div className="card-head"><h2>Histórico do dia</h2></div>
        <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>{hist.map((x, n) => (
          <li key={n}>{x.quando} · {x.usuario ?? "sistema"} · {ACAO[x.acao] ?? x.acao}
            {x.detalhes.refeicao ? `: ${String(x.detalhes.refeicao)}` : ""}{x.detalhes.motivo ? ` (${String(x.detalhes.motivo)})` : ""}
            {Array.isArray(x.detalhes.itens) && x.acao !== "confirmar" ? `: ${(x.detalhes.itens as { item?: string; quantidade: number; unidade?: string }[]).map((i) => `${i.item ?? ""} ${q(Number(i.quantidade))}${i.unidade ? " " + i.unidade : ""}`.trim()).join(", ")}` : ""}</li>
        ))}</ul></div>}
    </>
  );
}
