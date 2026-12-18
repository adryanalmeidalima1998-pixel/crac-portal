import { Acervo } from "@/components/acervo";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Kpi, PageHead, Vazio } from "@/components/ui";
import { data, moeda } from "@/lib/format";
import { SITUACOES, type TipoTitulo } from "@/lib/finance/titulos";
import { permite } from "@/lib/permissoes";
import { exigirArea } from "@/server/auth";
import { entidadesDoUsuario } from "@/server/entidades";
import { gravacaoLiberada, listarTitulos } from "@/server/finance/titulos";
import { listarCentros, listarNaturezas } from "@/server/cadastros";
import { SituacaoTitulo } from "./situacao-titulo";
import { AvisoGravacao } from "./aviso-gravacao";

const mesAno = (iso: string) => `${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

/** Lista de contas a pagar ou a receber (títulos), só das entidades do usuário. */
export async function TitulosLista({ tipo, sp }: { tipo: TipoTitulo; sp: Record<string, string | undefined> }) {
  const u = await exigirArea("financeiro");
  if (!permite(u.perfil, "fin.titulos", "ver")) notFound();
  const pagar = tipo === "pagar";
  const base = pagar ? "/financeiro/contas-a-pagar" : "/financeiro/contas-a-receber";
  const filtro = {
    tipo, situacao: sp.situacao, entidade: sp.entidade, natureza: sp.natureza, centro: sp.centro, q: sp.q,
    compDe: sp.compDe ? `${sp.compDe}-01` : null, compAte: sp.compAte ? `${sp.compAte}-01` : null, vencDe: sp.vencDe, vencAte: sp.vencAte,
  };
  const [linhas, todas, entidades, naturezas, centros] = await Promise.all([
    listarTitulos(u, filtro),
    listarTitulos(u, { tipo, entidade: sp.entidade }),
    entidadesDoUsuario(u),
    listarNaturezas(u).catch(() => []),
    listarCentros(u).catch(() => []),
  ]);
  const soma = (f: (t: (typeof todas)[number]) => boolean) => todas.filter(f).reduce((a, t) => a + t.saldo, 0);
  const qtd = (f: (t: (typeof todas)[number]) => boolean) => todas.filter(f).length;
  const inclui = permite(u.perfil, "fin.titulos", "incluir") && gravacaoLiberada();
  const qs = (extra: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...sp, ...extra })) if (v) p.set(k, v);
    const s = p.toString();
    return s ? `?${s}` : "";
  };
  const contar = (n:number)=>n===1?"1 título":n+" títulos";
  const totalLista = linhas.reduce((a, t) => a + t.valor_total, 0);
  const saldoLista = linhas.reduce((a, t) => a + t.saldo, 0);
  return (
    <>
      <PageHead titulo={pagar ? "Contas a pagar" : "Contas a receber"} kicker={pagar ? "Títulos de despesa por entidade, parceiro e vencimento" : "Títulos de receita por entidade, parceiro e vencimento"}>
        {inclui && <Link className="btn" href={`/financeiro/titulos/novo?tipo=${tipo}`}>{pagar ? "Nova conta a pagar" : "Nova conta a receber"}</Link>}
      </PageHead>
      <AvisoGravacao />
      <div className="grid grid-4" style={{ marginBottom: 14 }}>
        <Kpi label="Em aberto" valor={moeda(soma((t) => t.situacao === "aberto"))} foot={`${contar(qtd((t) => t.situacao === "aberto"))}`} />
        <Kpi label="Vencido" valor={<span className={soma((t) => t.vencida || t.situacao === "vencido") ? "neg" : undefined}>{moeda(soma((t) => t.vencida || t.situacao === "vencido"))}</span>}
          foot={`${contar(qtd((t) => t.vencida || t.situacao === "vencido"))}`} cor="#b42318" />
        <Kpi label="Pago parcialmente" valor={moeda(soma((t) => t.situacao === "parcial"))} foot={`saldo de ${contar(qtd((t) => t.situacao === "parcial"))}`} cor="#986400" />
        <Kpi label={pagar ? "Quitados" : "Recebidos"} valor={qtd((t) => t.situacao === "quitado")} foot="Liquidação completa" cor="#147d53" />
      </div>

      <div className="card no-print" style={{ marginBottom: 14, padding: 12 }}>
        <div className="toolbar" style={{ marginBottom: 10 }}>
          <Link className="chip" aria-current={!sp.situacao ? "true" : undefined} href={`${base}${qs({ situacao: undefined })}`}>Todos ativos</Link>
          {SITUACOES.map((s) => (
            <Link key={s.id} className="chip" aria-current={sp.situacao === s.id ? "true" : undefined} href={`${base}${qs({ situacao: s.id })}`}>{s.nome}</Link>
          ))}
        </div>
        <form className="toolbar" action={base}>
          {sp.situacao && <input type="hidden" name="situacao" value={sp.situacao} />}
          <input name="q" placeholder="Número, descrição, documento ou parceiro" defaultValue={sp.q ?? ""} style={{ minWidth: 220 }} aria-label="Buscar" />
          {entidades.length > 1 && (
            <select name="entidade" defaultValue={sp.entidade ?? ""} aria-label="Entidade">
              <option value="">Todas as entidades</option>
              {entidades.map((e) => <option key={e.id} value={e.id}>{e.nome_curto}</option>)}
            </select>
          )}
          <details className="filtros-extras" open={!!(sp.natureza||sp.centro||sp.vencDe||sp.vencAte||sp.compDe||sp.compAte)}><summary>Mais filtros</summary><div>
          <select name="natureza" defaultValue={sp.natureza ?? ""} aria-label="Natureza">
            <option value="">Todas as naturezas</option>
            {naturezas.filter((n) => n.tipo === (pagar ? "despesa" : "receita")).map((n) => <option key={n.id} value={n.id}>{n.nome}</option>)}
          </select>
          <select name="centro" defaultValue={sp.centro ?? ""} aria-label="Centro de custo">
            <option value="">Todos os centros</option>
            {centros.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </select>
          <label style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>Competência<input type="month" name="compDe" defaultValue={sp.compDe ?? ""} aria-label="Competência de" /></label>
          <label style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>a<input type="month" name="compAte" defaultValue={sp.compAte ?? ""} aria-label="Competência até" /></label>
          <label style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>Vencimento<input type="date" name="vencDe" defaultValue={sp.vencDe ?? ""} aria-label="Vencimento de" /></label>
          <label style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>a<input type="date" name="vencAte" defaultValue={sp.vencAte ?? ""} aria-label="Vencimento até" /></label>
          </div></details>
          <button className="btn btn-dark btn-sm">Filtrar</button>
          <Link className="btn btn-ghost btn-sm" href={base}>Limpar</Link>
        </form>
      </div>

      {linhas.length === 0 ? (
        <Vazio titulo={todas.length ? "Nenhum título com esses filtros" : pagar ? "Nenhuma conta a pagar lançada" : "Nenhuma conta a receber lançada"}>
          {!todas.length && inclui && <Link className="btn" href={`/financeiro/titulos/novo?tipo=${tipo}`}>Lançar a primeira</Link>}
          <span className="small">Os previstos que vieram da planilha continuam em <Link href={pagar ? "/contas-a-pagar" : "/contas-a-receber"}>Previstos {pagar ? "a pagar" : "a receber"}</Link>.</span>
        </Vazio>
      ) : (
        <div className="card table-wrap">
          <Acervo nome="títulos" buscaExterna><table className="titulos-financeiros">
            <thead>
              <tr><th>Nº</th><th>Parceiro / descrição</th><th>Entidade</th><th>Natureza · centro</th><th>Competência</th><th>Próx. vencimento</th><th>Situação</th><th className="num">Valor</th><th className="num">Saldo</th></tr>
            </thead>
            <tbody>
              {linhas.map((t) => (
                <tr key={t.id} data-vencido={t.vencida||t.situacao==="vencido"}>
                  <td style={{ whiteSpace: "nowrap" }}><Link href={`/financeiro/titulos/${t.id}`}><strong>{t.numero}</strong></Link></td>
                  <td className="ellipsis">
                    <Link href={`/financeiro/titulos/${t.id}`}>{t.parceiro}</Link>
                    <div className="small muted">{t.descricao}{t.documento ? ` · Doc. ${t.documento}` : ""}{t.parcelas > 1 ? ` · ${t.parcelas} parcelas` : ""}</div>
                  </td>
                  <td className="small">{t.entidade}</td>
                  <td className="small">{t.natureza}<div className="muted">{t.centro}</div></td>
                  <td>{mesAno(t.competencia)}</td>
                  <td>{data(t.proximo_vencimento)}</td>
                  <td><SituacaoTitulo situacao={t.situacao} vencida={t.vencida} tipo={t.tipo} /></td>
                  <td className="num">{moeda(t.valor_total)}</td>
                  <td className="num"><strong>{moeda(t.saldo)}</strong></td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr><td colSpan={7}><strong>{contar(linhas.length)}</strong></td><td className="num"><strong>{moeda(totalLista)}</strong></td><td className="num"><strong>{moeda(saldoLista)}</strong></td></tr>
            </tfoot>
          </table></Acervo>
        </div>
      )}
    </>
  );
}
