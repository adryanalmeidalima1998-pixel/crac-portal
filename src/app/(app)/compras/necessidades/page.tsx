import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead, Vazio } from "@/components/ui";
import { data, moeda } from "@/lib/format";
import { PRIORIDADES } from "@/lib/compras/requisicoes";
import { permite } from "@/lib/permissoes";
import { exigirArea } from "@/server/auth";
import { itensParaPedido } from "@/server/compras/pedidos";

export const metadata = { title: "Necessidades de compra" };
const qbr = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 3 });

/**
 * Fila da equipe de Compras: saldo autorizado das requisições aprovadas que ainda não está em
 * nenhum pedido. Marque os itens do mesmo fornecedor e gere o pedido (compra parcial é permitida).
 */
export default async function Necessidades() {
  const u = await exigirArea("compras");
  if (!permite(u.perfil, "cmp.pedidos", "incluir")) notFound();
  const lista = await itensParaPedido(u, null);
  const total = lista.reduce((a, n) => a + (n.valor_unitario_estimado ? Math.round(n.saldo * n.valor_unitario_estimado * 100) / 100 : 0), 0);
  return (
    <>
      <PageHead titulo="Necessidades de compra" kicker="Saldo autorizado das requisições aprovadas, ainda sem pedido">
        <Link className="btn btn-ghost" href="/compras/pedidos">Pedidos</Link>
      </PageHead>
      {lista.length === 0 ? <Vazio titulo="Nada a comprar agora" /> : (
        <form action="/compras/pedidos/novo" className="stack">
          <p className="small muted">Marque os itens que vão para o mesmo fornecedor. No pedido você pode reduzir a quantidade e deixar o resto para outro pedido.</p>
          <div className="card table-wrap">
            <table>
              <thead><tr><th></th><th>Requisição</th><th>Item</th><th>Centro</th><th className="num">Autorizado</th><th className="num">Em pedidos</th><th className="num">Saldo a pedir</th><th>Necessidade</th><th>Prioridade</th><th className="num">Estimado</th></tr></thead>
              <tbody>
                {lista.map((n) => (
                  <tr key={n.id}>
                    <td><input type="checkbox" name="item" value={n.id} aria-label={`Incluir ${n.descricao}`} /></td>
                    <td style={{ whiteSpace: "nowrap" }}><Link href={`/compras/requisicoes/${n.requisicao_id}`}><strong>{n.numero}</strong></Link><div className="small muted">{n.solicitante}</div></td>
                    <td className="ellipsis">{n.codigo && <span className="small muted">{n.codigo} · </span>}{n.descricao}</td>
                    <td className="small">{n.centro}</td>
                    <td className="num">{qbr(n.autorizado)} {n.unidade}</td>
                    <td className="num">{n.em_pedidos ? qbr(n.em_pedidos) : "-"}</td>
                    <td className="num"><strong>{qbr(n.saldo)} {n.unidade}</strong></td>
                    <td>{data(n.data_necessidade)}</td>
                    <td className="small">{PRIORIDADES[n.prioridade as keyof typeof PRIORIDADES]}</td>
                    <td className="num">{n.valor_unitario_estimado ? moeda(Math.round(n.saldo * n.valor_unitario_estimado * 100) / 100) : "-"}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot><tr><td colSpan={9}><strong>{lista.length} item(ns)</strong></td><td className="num"><strong>{moeda(total)}</strong></td></tr></tfoot>
            </table>
          </div>
          <div className="toolbar"><button className="btn">Gerar pedido com os itens marcados</button></div>
        </form>
      )}
    </>
  );
}
