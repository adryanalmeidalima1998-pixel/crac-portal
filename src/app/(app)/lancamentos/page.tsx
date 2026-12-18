import { Acervo } from "@/components/acervo";
import { podeLegado } from "@/server/finance/escopo-legado";
import { redirect as redirecionarLegado } from "next/navigation";
import Link from "next/link";
import { PageHead, Vazio } from "@/components/ui";
import { data, moeda } from "@/lib/format";
import { exigirUsuario, podeEditar } from "@/server/auth";
import { listar, opcoes, POR_PAGINA } from "@/server/finance/lancamentos";
import { Situacao } from "@/components/situacao";

export const metadata = { title: "Lançamentos" };
type SP = Promise<Record<string, string | undefined>>;

export default async function Lancamentos({ searchParams }: { searchParams: SP }) {
  const u = await exigirUsuario();
  if(!await podeLegado(u))redirecionarLegado("/financeiro/executivo");
  const sp = await searchParams;
  const pagina = Math.max(1, Number(sp.pagina) || 1);
  const [r, op] = await Promise.all([listar({ ...sp, pagina }), opcoes()]);
  const qs = (extra: Record<string, string>) => new URLSearchParams({ ...(Object.fromEntries(Object.entries(sp).filter(([, v]) => v)) as Record<string, string>), ...extra }).toString();
  const paginas = Math.ceil(r.qtd / POR_PAGINA);
  return (
    <>
      <PageHead titulo="Lançamentos" kicker="Todas as receitas e despesas">
        <a className="btn btn-ghost" href={`/api/exportar?${qs({})}`}>Exportar Excel</a>
        {podeEditar(u) && <Link className="btn" href="/lancamentos/novo">Novo lançamento</Link>}
      </PageHead>
      <form className="card toolbar no-print" style={{ marginBottom: 14, padding: 12 }}>
        <input name="q" placeholder="Buscar descrição, fornecedor, NF" defaultValue={sp.q ?? ""} style={{ minWidth: 220 }} />
        <select name="tipo" defaultValue={sp.tipo ?? ""}><option value="">Receitas e despesas</option><option value="receita">Receitas</option><option value="despesa">Despesas</option></select>
        <select name="situacao" defaultValue={sp.situacao ?? ""}><option value="">Qualquer situação</option><option value="realizado">Pagos/recebidos</option><option value="previsto">Em aberto</option><option value="atrasado">Em atraso</option><option value="cancelado">Cancelados</option></select>
        <select name="categoria" defaultValue={sp.categoria ?? ""}><option value="">Todas as categorias</option>{op.categorias.map((c) => <option key={c.id} value={c.id}>{c.nome} ({c.tipo})</option>)}</select>
        <select name="centro" defaultValue={sp.centro ?? ""}><option value="">Todos os centros</option>{op.centros.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select>
        <label style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>De<input type="date" name="de" defaultValue={sp.de ?? ""} /></label>
        <label style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>até<input type="date" name="ate" defaultValue={sp.ate ?? ""} /></label>
        {sp.importacao && <input type="hidden" name="importacao" value={sp.importacao} />}
        <button className="btn btn-dark btn-sm">Filtrar</button>
        <Link className="btn btn-ghost btn-sm" href="/lancamentos">Limpar</Link>
      </form>
      <div className="grid grid-3" style={{ marginBottom: 14 }}>
        <div className="card"><span className="kpi-label">Lançamentos</span><div className="kpi-value">{r.qtd.toLocaleString("pt-BR")}</div></div>
        <div className="card"><span className="kpi-label">Receitas</span><div className="kpi-value pos">{moeda(r.receitas)}</div></div>
        <div className="card"><span className="kpi-label">Despesas</span><div className="kpi-value neg">{moeda(r.despesas)}</div></div>
      </div>
      {r.linhas.length === 0 ? <Vazio titulo="Nenhum lançamento encontrado" /> : (
        <div className="card table-wrap">
          <Acervo><table>
            <thead><tr><th>Competência</th><th>Descrição</th><th>Categoria</th><th>Centro</th><th>Vencimento</th><th>Situação</th><th className="num">Valor</th></tr></thead>
            <tbody>
              {r.linhas.map((l) => (
                <tr key={l.id}>
                  <td>{data(l.competencia)}</td>
                  <td className="ellipsis">
                    {podeEditar(u) ? <Link href={`/lancamentos/${l.id}`}>{l.descricao}</Link> : l.descricao}
                    {(l.contraparte || l.documento) && <div className="small muted">{[l.contraparte, l.documento && `Doc. ${l.documento}`].filter(Boolean).join(" · ")}</div>}
                  </td>
                  <td className="small">{l.categoria ?? "-"}</td>
                  <td className="small">{l.centro ?? "-"}</td>
                  <td>{data(l.vencimento)}</td>
                  <td><Situacao l={l} /></td>
                  <td className={`num ${l.tipo === "receita" ? "pos" : ""}`}>{l.tipo === "despesa" ? "-" : ""}{moeda(l.valor)}</td>
                </tr>
              ))}
            </tbody>
          </table></Acervo>
          {paginas > 1 && (
            <div className="toolbar" style={{ marginTop: 12 }}>
              {pagina > 1 && <Link className="btn btn-ghost btn-sm" href={`?${qs({ pagina: String(pagina - 1) })}`}>Anterior</Link>}
              <span className="small muted">Página {pagina} de {paginas}</span>
              {pagina < paginas && <Link className="btn btn-ghost btn-sm" href={`?${qs({ pagina: String(pagina + 1) })}`}>Próxima</Link>}
            </div>
          )}
        </div>
      )}
    </>
  );
}
