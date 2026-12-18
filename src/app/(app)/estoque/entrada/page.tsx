import { Acervo } from "@/components/acervo";
import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead, Vazio } from "@/components/ui";
import { EntradaAvulsaForm } from "@/components/estoque-movimento-forms";
import { data, moeda } from "@/lib/format";
import { hojeBR } from "@/lib/periodo";
import { permite } from "@/lib/permissoes";
import { RECEBIMENTO } from "@/lib/compras/pedidos";
import { exigirArea } from "@/server/auth";
import { pedidosAReceber } from "@/server/compras/recebimentos";
import { opcoesMovimento } from "@/server/estoque";

export const metadata = { title: "Registrar entrada" };

/** Entrada no estoque: pelo pedido de compra (com nota fiscal e título) ou avulsa (doação, devolução, inventário). */
export default async function Entrada({ searchParams }: { searchParams: Promise<{ item?: string; local?: string }> }) {
  const u = await exigirArea("estoque");
  if (!permite(u.perfil, "est.estoque", "movimentar")) notFound();
  const sp = await searchParams;
  const [pedidos, opcoes] = await Promise.all([pedidosAReceber(u), opcoesMovimento()]);
  const material = pedidos.filter((p) => p.natureza === "material");
  return (
    <>
      <PageHead titulo="Registrar entrada" kicker="Compra recebida pelo pedido, ou entrada avulsa sem obrigação financeira" />
      <div className="card stack" style={{ marginBottom: 14 }}>
        <div className="card-head"><h2>De pedido de compra</h2><span className="card-note">{material.length} pedido(s) aguardando entrega</span></div>
        {material.length === 0 ? <Vazio titulo="Nenhum pedido aprovado aguardando entrega" /> : (
          <div className="table-wrap">
            <Acervo><table>
              <thead><tr><th>Pedido</th><th>Fornecedor</th><th>Entrega prevista</th><th>Recebimento</th><th className="num">Itens pendentes</th><th className="num">Total</th><th></th></tr></thead>
              <tbody>
                {material.map((p) => (
                  <tr key={p.id}>
                    <td><Link href={`/compras/pedidos/${p.id}`}><strong>{p.numero}</strong></Link></td>
                    <td className="ellipsis">{p.fornecedor}</td>
                    <td>{p.prazo_entrega ? data(p.prazo_entrega) : "-"}</td>
                    <td><span className={`badge ${RECEBIMENTO[p.status_recebimento as keyof typeof RECEBIMENTO].badge}`}>{RECEBIMENTO[p.status_recebimento as keyof typeof RECEBIMENTO].nome}</span></td>
                    <td className="num">{p.itens}</td>
                    <td className="num">{moeda(p.total)}</td>
                    <td><Link className="btn btn-sm" href={`/compras/pedidos/${p.id}/receber`}>Receber</Link></td>
                  </tr>
                ))}
              </tbody>
            </table></Acervo>
          </div>
        )}
      </div>
      <div className="card stack">
        <h2>Entrada avulsa</h2>
        <EntradaAvulsaForm itens={opcoes.itens} locais={opcoes.locais} chave={randomUUID()} hoje={hojeBR().iso} inicial={{ item_id: sp.item, local_id: sp.local }} />
      </div>
    </>
  );
}
