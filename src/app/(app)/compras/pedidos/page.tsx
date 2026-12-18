import { Acervo } from "@/components/acervo";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead, Vazio } from "@/components/ui";
import { data, moeda } from "@/lib/format";
import { RECEBIMENTO, STATUS_PEDIDO, type StatusPedido, type StatusRecebimento } from "@/lib/compras/pedidos";
import { permite } from "@/lib/permissoes";
import { exigirArea } from "@/server/auth";
import { eAprovador } from "@/server/compras/requisicoes";
import { listarPedidos } from "@/server/compras/pedidos";

export const metadata = { title: "Pedidos de compra" };

/** Pedidos: Compras e financeiro veem todos; o aprovador vê os que a alçada de pedido cobre. */
export default async function Pedidos({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const u = await exigirArea("compras");
  const todos = permite(u.perfil, "cmp.pedidos", "ver_todas");
  const aprovador = await eAprovador(u, "pedido");
  if (!todos && !aprovador) notFound();
  const sp = await searchParams;
  const escopo = !todos || sp.escopo === "aprovar" ? "aprovar" : "todos";
  const [lista, paraAprovar] = await Promise.all([
    listarPedidos(u, { escopo, status: sp.status, recebimento: sp.recebimento, origem: sp.origem, q: sp.q }),
    aprovador ? listarPedidos(u, { escopo: "aprovar" }).then((l) => l.length) : Promise.resolve(0),
  ]);
  const base = "/compras/pedidos";
  const inclui = permite(u.perfil, "cmp.pedidos", "incluir");
  return (
    <>
      <PageHead titulo="Pedidos de compra" kicker={escopo === "aprovar" ? "Aguardando a sua decisão (dentro da sua alçada)" : "Compromissos de compra com fornecedores"}>
        {inclui && <Link className="btn btn-ghost" href="/compras/necessidades">Gerar de requisição</Link>}
        {inclui && <Link className="btn" href="/compras/necessidades">Criar de requisição</Link>}
      </PageHead>
      <div className="toolbar" style={{ marginBottom: 12 }}>
        {todos && <Link className="chip" aria-current={escopo === "todos" ? "true" : undefined} href={`${base}?escopo=todos`}>Todos</Link>}
        {aprovador && <Link className="chip" aria-current={escopo === "aprovar" ? "true" : undefined} href={`${base}?escopo=aprovar`}>Para minha aprovação{paraAprovar ? ` (${paraAprovar})` : ""}</Link>}
      </div>
      <form className="card toolbar no-print" style={{ marginBottom: 14, padding: 12 }} action={base}>
        <input type="hidden" name="escopo" value={escopo} />
        <input name="q" placeholder="Nº, fornecedor ou item" defaultValue={sp.q ?? ""} aria-label="Buscar" style={{ minWidth: 200 }} />
        <select name="status" defaultValue={sp.status ?? ""} aria-label="Aprovação">
          <option value="">Toda situação de aprovação</option>
          {(Object.keys(STATUS_PEDIDO) as StatusPedido[]).map((s) => <option key={s} value={s}>{STATUS_PEDIDO[s].nome}</option>)}
        </select>
        <details className="filtros-extras" open={!!(sp.recebimento||sp.origem)}><summary>Mais filtros</summary><div><select name="recebimento" defaultValue={sp.recebimento ?? ""} aria-label="Recebimento">
          <option value="">Todo recebimento</option>
          {(Object.keys(RECEBIMENTO) as StatusRecebimento[]).map((s) => <option key={s} value={s}>{RECEBIMENTO[s].nome}</option>)}
        </select>
        <select name="origem" defaultValue={sp.origem ?? ""} aria-label="Origem">
          <option value="">Toda origem</option><option value="requisicao">De requisição</option><option value="direto">Direto</option>
        </select>
        </div></details><button className="btn btn-dark btn-sm">Filtrar</button>
        <Link className="btn btn-ghost btn-sm" href={`${base}?escopo=${escopo}`}>Limpar</Link>
      </form>
      {lista.length === 0 ? <Vazio titulo={escopo === "aprovar" ? "Nada aguardando a sua aprovação" : "Nenhum pedido encontrado"} /> : (
        <div className="card table-wrap">
          <Acervo nome="pedidos" buscaExterna><table>
            <thead><tr><th>Nº</th><th>Fornecedor</th><th>Origem</th><th>Data</th><th>Entrega</th><th>Aprovação</th><th>Recebimento</th><th>Próxima ação</th><th className="num">Total</th></tr></thead>
            <tbody>
              {lista.map((p) => (
                <tr key={p.id}>
                  <td style={{ whiteSpace: "nowrap" }}><Link href={`${base}/${p.id}`}><strong>{p.numero}</strong></Link><div className="small muted">{p.criador}</div></td>
                  <td className="ellipsis">{p.fornecedor}</td>
                  <td className="small">{p.origem === "direto" ? <span className="badge badge-atencao">Direto</span> : p.requisicoes.join(", ")}</td>
                  <td>{data(p.data_pedido)}</td>
                  <td>{p.prazo_entrega ? data(p.prazo_entrega) : "-"}</td>
                  <td><span className={`badge ${STATUS_PEDIDO[p.status].badge}`}>{STATUS_PEDIDO[p.status].nome}</span></td>
                  <td><span className={`badge ${RECEBIMENTO[p.status_recebimento].badge}`}>{RECEBIMENTO[p.status_recebimento].nome}</span></td>
                  <td className="small">{escopo === "aprovar" ? <strong>Você (aprovar)</strong> : p.proxima}</td>
                  <td className="num">{moeda(p.total)}</td>
                </tr>
              ))}
            </tbody>
          </table></Acervo>
        </div>
      )}
    </>
  );
}
