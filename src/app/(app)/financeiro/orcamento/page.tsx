import { ResumoGoiano } from "@/components/resumo-goiano";
import { Acervo } from "@/components/acervo";
import { SeletorTemporada } from "@/components/temporada-financeira";
import { temporadaFinanceira } from "@/server/finance/temporadas";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FormGer } from "@/components/gerencial-forms";
import { FiltroPeriodo, Kpi, PageHead, uuidOuNull, Vazio } from "@/components/ui";
import { ESTAGIOS } from "@/lib/finance/gerencial";
import { data, moeda } from "@/lib/format";
import { exigirUsuario } from "@/server/auth";
import { nomesCadastro, orcamentoComparado, origensDaLinha, podeGerencial } from "@/server/finance/gerencial";
import { historicoOrcamento } from "@/server/finance/orcamento";

export const metadata = { title: "Orçamento por centro de custo" };
type SP = Promise<Record<string, string | undefined>>;

export default async function Orcamento({ searchParams }: { searchParams: SP }) {
  const u = await exigirUsuario();
  if (!podeGerencial(u, "ver")) notFound();
  const sp = await searchParams;
  const temporada = await temporadaFinanceira(sp);
  const p = temporada.periodo;
  const f = { de: p.de, ate: p.ate, centro: uuidOuNull(sp.centro), entidade: uuidOuNull(sp.entidade) };
  const nat = sp.natureza === "sem" ? null : uuidOuNull(sp.natureza);
  const detalhar = sp.natureza !== undefined && f.centro;
  const [cmp, nomes, hist, origens] = await Promise.all([
    orcamentoComparado(u, f), nomesCadastro(), historicoOrcamento(u, f, 15),
    detalhar ? origensDaLinha(u, { ...f, natureza: nat }) : Promise.resolve(null),
  ]);
  const centros = nomes.listas.centros.map((c) => ({ id: c.id, nome: c.codigo ? `${c.codigo} · ${c.nome}` : c.nome }));
  const tot = cmp.linhas.reduce((a, l) => ({ o: a.o + l.orcado, c: a.c + l.comprometido, r: a.r + l.realizado }), { o: 0, c: 0, r: 0 });
  const podeOrcar = podeGerencial(u, "orcar");
  const qs = (extra: Record<string, string>) => new URLSearchParams({ temporada: String(temporada.ano), de: f.de, ate: f.ate, ...(f.centro ? { centro: f.centro } : {}), ...(f.entidade ? { entidade: f.entidade } : {}), ...extra }).toString();
  const mesInicial = temporada.mesPadrao >= f.de.slice(0, 7) && temporada.mesPadrao <= f.ate.slice(0, 7)
    ? temporada.mesPadrao : f.de.slice(0, 7);

  return (
    <>
      <PageHead titulo="Orçamento por centro de custo" kicker="Previsto, comprometido e realizado por centro de custo, natureza e competência">
        <a className="btn btn-ghost" href={`/api/financeiro/gerencial?tipo=orcamento&${qs({})}`}>Exportar Excel</a>
      </PageHead>
      <SeletorTemporada base="/financeiro/orcamento" temporada={temporada} />
      <ResumoGoiano usuario={u} ano={temporada.ano} entidade={f.entidade} centros />
      <FiltroPeriodo base="/financeiro/orcamento" temporada={temporada.ano} periodo={p.id} de={f.de} ate={f.ate} centro={f.centro} centros={centros} extra={{ entidade: f.entidade ?? undefined }} />
      {tot.o === 0 && temporada.ano === temporada.atual && <p className="alert" style={{ marginBottom: 14 }}>Sem distribuição por centro de custo nesta seleção. A previsão da competição é acompanhada separadamente.</p>}
      <div className="grid grid-4" style={{ marginBottom: 14 }}>
        <Kpi label="Orçado por centro" valor={tot.o ? moeda(tot.o) : "—"} cor="#063b5c" />
        <Kpi label="Comprometido" valor={moeda(tot.c)} foot="Pedidos a faturar, notas sem título, títulos em aberto e previstos" cor="#986400" />
        <Kpi label="Realizado" valor={moeda(tot.r)} foot="Pago (baixas e lançamentos realizados)" cor="#b42318" />
        <Kpi label="Saldo do orçamento" valor={tot.o ? <span className={tot.o - tot.c - tot.r < 0 ? "neg" : "pos"}>{moeda(tot.o - tot.c - tot.r)}</span> : "—"} foot={tot.o ? `${Math.round(((tot.c + tot.r) / tot.o) * 100)}% usado` : "Sem distribuição por centro"} cor="#18181b" />
      </div>

      {origens && (
        <div className="card table-wrap" style={{ marginBottom: 14 }}>
          <div className="card-head">
            <h2>Origem dos valores: {nomes.centros.get(f.centro!)} · {nat ? nomes.naturezas.get(nat) : "natureza a definir"}</h2>
            <Link className="small" href={`/financeiro/orcamento?${qs({})}`}>Fechar</Link>
          </div>
          {origens.length ? (
            <Acervo matriz><table>
              <thead><tr><th>Estágio</th><th>Origem</th><th>Descrição</th><th>Competência</th><th>Vencimento ou pagamento</th><th className="num">Valor</th></tr></thead>
              <tbody>
                {origens.map((o, i) => (
                  <tr key={`${o.origem_id}-${i}`}>
                    <td><span className={`badge ${o.estagio === "realizado" ? "badge-ok" : o.estagio === "pedido" ? "badge-info" : "badge-atencao"}`}>{ESTAGIOS[o.estagio]}</span></td>
                    <td>{o.href ? <Link href={o.href}>{o.origem_numero}</Link> : o.origem_numero}</td>
                    <td className="ellipsis">{o.descricao}</td><td>{data(o.competencia).slice(3)}</td><td>{o.data_fluxo ? data(o.data_fluxo) : "-"}</td><td className="num">{moeda(o.valor)}</td>
                  </tr>
                ))}
                <tr><td colSpan={5}><b>Total</b></td><td className="num"><b>{moeda(origens.reduce((a, o) => a + o.valor, 0))}</b></td></tr>
              </tbody>
            </table></Acervo>
          ) : <p className="muted small">Nenhum valor comprometido ou realizado nesta linha.</p>}
          <p className="small muted" style={{ marginTop: 8 }}>Pedidos e títulos de compra entram pelo rateio do pedido entre os centros de custo. Quando a nota chega, o valor sai de “pedido” e entra em “título”; quando é pago, sai de “título” e entra em “realizado”.</p>
        </div>
      )}

      <div className="card table-wrap" style={{ marginBottom: 14 }}>
        <div className="card-head"><h2>Centro de custo x natureza</h2><span className="card-note">Clique no total para ver de onde vem cada valor</span></div>
        {cmp.linhas.length ? (
          <Acervo matriz><table>
            <thead><tr><th>Centro de custo</th><th>Natureza</th><th className="num">Orçado</th><th className="num">Pedidos</th><th className="num">Títulos e notas</th><th className="num">Realizado</th><th className="num">Total</th><th className="num">Saldo</th></tr></thead>
            <tbody>
              {cmp.linhas.map((l) => (
                <tr key={`${l.centro_custo_id}|${l.natureza_id}`}>
                  <td className="ellipsis">{l.centro}</td><td className="ellipsis">{l.natureza}</td>
                  <td className="num">{l.orcado ? moeda(l.orcado) : "—"}</td><td className="num muted">{moeda(l.pedido)}</td><td className="num muted">{moeda(l.sem_titulo + l.titulo_aberto + l.previsto)}</td>
                  <td className="num">{moeda(l.realizado)}</td>
                  <td className="num">{l.centro_custo_id ? <Link href={`/financeiro/orcamento?${qs({ centro: l.centro_custo_id, natureza: l.natureza_id ?? "sem" })}`}><b>{moeda(l.total)}</b></Link> : <b>{moeda(l.total)}</b>}</td>
                  <td className={`num ${l.saldo < 0 ? "neg" : ""}`}>{l.orcado ? moeda(l.saldo) : "-"}{l.uso_pct !== null && <div className="small muted">{l.uso_pct.toLocaleString("pt-BR")}% usado</div>}</td>
                </tr>
              ))}
            </tbody>
          </table></Acervo>
        ) : <Vazio titulo="Nada no período">Nenhuma rubrica ou despesa neste filtro.</Vazio>}
      </div>

      <div className="grid grid-2">
        <div className="card">
          <div className="card-head"><h2>Lançar orçamento</h2><span className="card-note">Mesmo valor para cada mês do intervalo. Valor 0 remove a previsão.</span></div>
          {podeOrcar ? (
            <FormGer campos={{ acao: "orcar" }} rotulo="Gravar orçamento">
              <div className="form-row">
                <label>Entidade<select name="entidade_id" required defaultValue={nomes.listas.entidades.find((e) => e.nome === "CRAC")?.id}>{nomes.listas.entidades.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}</select></label>
                <label>Centro de custo<select name="centro_custo_id" required defaultValue={f.centro ?? ""}><option value="" disabled>Escolha</option>{centros.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select></label>
              </div>
              <label>Natureza (despesa)<select name="natureza_id" required defaultValue=""><option value="" disabled>Escolha</option>{nomes.listas.naturezas.filter((n) => n.tipo === "despesa").map((n) => <option key={n.id} value={n.id}>{n.nome}</option>)}</select></label>
              <div className="form-row">
                <label>De (mês)<input type="month" name="de" required key={temporada.ano} min={temporada.inicio.slice(0, 7)} max={temporada.fim.slice(0, 7)} defaultValue={mesInicial} /></label>
                <label>Até (mês)<input type="month" name="ate" required key={temporada.ano} min={temporada.inicio.slice(0, 7)} max={temporada.fim.slice(0, 7)} defaultValue={mesInicial} /></label>
                <label>Valor mensal (R$)<input name="valor" inputMode="decimal" required placeholder="0,00" /></label>
              </div>
              <label>Observação<input name="observacao" maxLength={300} placeholder="Ex.: reajuste aprovado em reunião de diretoria" /></label>
            </FormGer>
          ) : <p className="muted small">Só a presidência e o administrador alteram o orçamento. O financeiro acompanha.</p>}
        </div>
        <div className="card table-wrap">
          <div className="card-head"><h2>Últimas alterações</h2></div>
          {hist.length ? (
            <table>
              <tbody>
                {hist.map((h, i) => (
                  <tr key={i}>
                    <td className="small">{h.criado_em}<div className="muted">{h.usuario ?? "-"}</div></td>
                    <td className="small ellipsis">{h.centro}<div className="muted">{h.natureza} · {data(h.competencia).slice(3)}</div></td>
                    <td className="num small">{h.valor_anterior === null ? "novo" : moeda(h.valor_anterior)} → {h.valor_novo === null ? "removido" : moeda(h.valor_novo)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <p className="muted small">Nenhum orçamento lançado ainda.</p>}
        </div>
      </div>
    </>
  );
}
