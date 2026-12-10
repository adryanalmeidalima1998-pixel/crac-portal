import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead, Vazio } from "@/components/ui";
import { data, moeda } from "@/lib/format";
import { PRIORIDADES } from "@/lib/compras/requisicoes";
import { permite } from "@/lib/permissoes";
import { exigirArea } from "@/server/auth";
import { necessidadesDeCompra } from "@/server/compras/requisicoes";

export const metadata = { title: "Necessidades de compra" };
const qbr = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 3 });

/** Fila da equipe de Compras: o que sobrou para comprar das requisições aprovadas (depois do atendimento pelo almoxarifado). */
export default async function Necessidades() {
  const u = await exigirArea("compras");
  if (!permite(u.perfil, "cmp.requisicoes", "comprar")) notFound();
  const lista = await necessidadesDeCompra(u);
  const total = lista.reduce((a, n) => a + (n.valor_unitario_estimado ? Math.round(n.qtd_compra * n.valor_unitario_estimado * 100) / 100 : 0), 0);
  return (
    <>
      <PageHead titulo="Necessidades de compra" kicker="Saldo a comprar das requisições aprovadas" />
      <p className="alert alert-info" style={{ marginBottom: 14 }}>
        A cotação e o pedido de compra entram na próxima etapa. Por enquanto esta fila mostra o que comprar, para quem e até quando.
      </p>
      {lista.length === 0 ? <Vazio titulo="Nada a comprar agora" /> : (
        <div className="card table-wrap">
          <table>
            <thead><tr><th>Requisição</th><th>Item</th><th>Centro</th><th className="num">Pedido</th><th className="num">Do estoque</th><th className="num">A comprar</th><th>Necessidade</th><th>Prioridade</th><th className="num">Estimado</th></tr></thead>
            <tbody>
              {lista.map((n) => (
                <tr key={n.id}>
                  <td style={{ whiteSpace: "nowrap" }}><Link href={`/compras/requisicoes/${n.requisicao_id}`}><strong>{n.numero}</strong></Link><div className="small muted">{n.solicitante}</div></td>
                  <td className="ellipsis">{n.codigo && <span className="small muted">{n.codigo} · </span>}{n.descricao}</td>
                  <td className="small">{n.centro}</td>
                  <td className="num">{qbr(n.quantidade)} {n.unidade}</td>
                  <td className="num">{n.qtd_estoque ? qbr(n.qtd_estoque) : "-"}</td>
                  <td className="num"><strong>{qbr(n.qtd_compra)} {n.unidade}</strong></td>
                  <td>{data(n.data_necessidade)}</td>
                  <td className="small">{PRIORIDADES[n.prioridade as keyof typeof PRIORIDADES]}</td>
                  <td className="num">{n.valor_unitario_estimado ? moeda(Math.round(n.qtd_compra * n.valor_unitario_estimado * 100) / 100) : "-"}</td>
                </tr>
              ))}
            </tbody>
            <tfoot><tr><td colSpan={8}><strong>{lista.length} item(ns)</strong></td><td className="num"><strong>{moeda(total)}</strong></td></tr></tfoot>
          </table>
        </div>
      )}
    </>
  );
}
