import { Acervo } from "@/components/acervo";
import { podeLegado } from "@/server/finance/escopo-legado";
import { redirect as redirecionarLegado } from "next/navigation";
import { SeletorTemporada } from "@/components/temporada-financeira";
import { temporadaFinanceira } from "@/server/finance/temporadas";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FormGer } from "@/components/gerencial-forms";
import { FiltroPeriodo, Kpi, PageHead } from "@/components/ui";
import { GRUPOS } from "@/lib/folha/planilha";
import { mesCurto, moeda } from "@/lib/format";
import { exigirUsuario } from "@/server/auth";
import { movimentos, nomesCadastro, podeGerencial } from "@/server/finance/gerencial";
import { custoPessoalAgregado, mapaFolha } from "@/server/finance/orcamento";

export const metadata = { title: "Custos por centro" };

export default async function Custos({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const u = await exigirUsuario();
  if(!await podeLegado(u))redirecionarLegado("/financeiro/executivo");
  if (!podeGerencial(u, "ver")) notFound();
  const sp = await searchParams;
  const temporada = await temporadaFinanceira(sp);
  const p = temporada.periodo;
  const [movs, nomes, folha, mapa] = await Promise.all([movimentos(), nomesCadastro(), custoPessoalAgregado(p.de, p.ate), mapaFolha()]);
  const sel = movs.filter((m) => m.tipo === "despesa" && m.competencia >= `${p.de.slice(0, 7)}-01` && m.competencia <= `${p.ate.slice(0, 7)}-01`);
  const porCc = new Map<string, { comprometido: number; realizado: number }>();
  for (const m of sel) {
    const k = m.centro_custo_id ?? "";
    const r = porCc.get(k) ?? { comprometido: 0, realizado: 0 };
    if (m.estagio === "realizado") r.realizado += m.valor; else r.comprometido += m.valor;
    porCc.set(k, r);
  }
  const linhasCc = [...porCc.entries()].map(([id, v]) => ({ id, nome: nomes.centros.get(id) ?? "Sem centro de custo", ...v, total: v.comprometido + v.realizado })).sort((a, b) => b.total - a.total);
  const totalGeral = linhasCc.reduce((a, l) => a + l.total, 0);
  const meses = [...new Set(folha.map((f) => f.competencia))];
  const grupos = [...new Set([...GRUPOS, ...folha.map((f) => f.grupo)])];
  const custoFolha = folha.reduce((a, f) => a + f.custo, 0);
  const podeMapear = podeGerencial(u, "orcar");
  const crac = nomes.listas.entidades.find((e) => e.nome === "CRAC")?.id;
  const despesas = nomes.listas.naturezas.filter((n) => n.tipo === "despesa");
  const centros = nomes.listas.centros.map((c) => ({ id: c.id, nome: c.codigo ? `${c.codigo} · ${c.nome}` : c.nome }));

  return (
    <>
      <PageHead titulo="Custos por centro" kicker="Compras, títulos, previstos e folha por centro de custo, sem dados individuais" />
      <SeletorTemporada base="/financeiro/custos" temporada={temporada} />
      <FiltroPeriodo base="/financeiro/custos" temporada={temporada.ano} periodo={p.id} de={p.de} ate={p.ate} />
      <div className="grid grid-3" style={{ marginBottom: 14 }}>
        <Kpi label="Despesa total no período" valor={moeda(totalGeral)} foot="Comprometido + realizado, pela competência" cor="#b42318" />
        <Kpi label="Custo de pessoal (folha)" valor={moeda(custoFolha)} foot={`${meses.length} mês(es) de folha no período`} cor="#063b5c" />
        <Kpi label="Centros com despesa" valor={linhasCc.length} cor="#18181b" />
      </div>
      <div className="grid grid-2" style={{ marginBottom: 14 }}>
        <div className="card table-wrap">
          <div className="card-head"><h2>Despesa por centro de custo</h2><Link className="small" href={`/financeiro/orcamento?de=${p.de}&ate=${p.ate}`}>Comparar com o orçamento</Link></div>
          <Acervo matriz><table>
            <thead><tr><th>Centro</th><th className="num">Comprometido</th><th className="num">Realizado</th><th className="num">Total</th></tr></thead>
            <tbody>
              {linhasCc.map((l) => (
                <tr key={l.id}><td className="ellipsis">{l.id ? <Link href={`/financeiro/orcamento?de=${p.de}&ate=${p.ate}&centro=${l.id}`}>{l.nome}</Link> : l.nome}</td>
                  <td className="num muted">{moeda(l.comprometido)}</td><td className="num">{moeda(l.realizado)}</td><td className="num"><b>{moeda(l.total)}</b></td></tr>
              ))}
              {!linhasCc.length && <tr><td colSpan={4} className="muted small">Sem despesas no período.</td></tr>}
            </tbody>
          </table></Acervo>
        </div>
        <div className="card table-wrap">
          <div className="card-head"><h2>Folha por grupo</h2><span className="card-note">Total do grupo, sem nomes nem salários</span></div>
          {meses.length ? (
            <Acervo matriz><table>
              <thead><tr><th>Grupo</th><th>Centro de custo</th>{meses.slice(-4).map((m) => <th key={m} className="num">{mesCurto(m)}</th>)}</tr></thead>
              <tbody>
                {grupos.filter((g) => folha.some((f) => f.grupo === g)).map((g) => {
                  const cc = mapa.find((m) => m.grupo === g)?.centro_custo_id;
                  return (
                    <tr key={g}><td>{g}</td><td className="small">{cc ? nomes.centros.get(cc) : <span className="muted">não ligado</span>}</td>
                      {meses.slice(-4).map((m) => { const x = folha.find((f) => f.grupo === g && f.competencia === m); return <td key={m} className="num">{x ? moeda(x.custo) : "-"}<div className="small muted">{x ? `${x.pessoas} pess.` : ""}</div></td>; })}
                    </tr>
                  );
                })}
              </tbody>
            </table></Acervo>
          ) : <p className="muted small">Nenhuma folha no período.</p>}
          <p className="small muted" style={{ marginTop: 8 }}>O detalhe por pessoa fica em <Link href="/folha">Folha e custos</Link>, só para presidência, financeiro e administrador. O pagamento da folha entra nos custos acima quando é lançado ou baixado no financeiro; esta tabela é a apuração da folha.</p>
        </div>
      </div>
      {podeMapear && (
        <div className="card">
          <div className="card-head"><h2>Ligar grupo da folha ao centro de custo</h2><span className="card-note">Usado nos relatórios e no painel</span></div>
          <FormGer campos={{ acao: "mapear_folha", entidade_id: crac ?? "" }} rotulo="Gravar ligação">
            <div className="form-row">
              <label>Grupo<select name="grupo" required>{grupos.map((g) => <option key={g}>{g}</option>)}</select></label>
              <label>Centro de custo<select name="centro_custo_id" required defaultValue=""><option value="" disabled>Escolha</option>{centros.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select></label>
              <label>Natureza<select name="natureza_id" required defaultValue=""><option value="" disabled>Escolha</option>{despesas.map((n) => <option key={n.id} value={n.id}>{n.nome}</option>)}</select></label>
            </div>
          </FormGer>
        </div>
      )}
    </>
  );
}
