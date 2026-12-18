import { Acervo } from "@/components/acervo";
import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead, Vazio } from "@/components/ui";
import { ConfirmarEntrega } from "@/components/requisicao-acoes";
import { data } from "@/lib/format";
import { PRIORIDADES } from "@/lib/compras/requisicoes";
import { permite } from "@/lib/permissoes";
import { exigirArea } from "@/server/auth";
import { entregasPendentes } from "@/server/estoque";

export const metadata = { title: "Entregas a confirmar" };
const qbr = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 3 });

/** Itens reservados na aprovação das requisições. A baixa física acontece aqui, na entrega confirmada. */
export default async function Entregas() {
  const u = await exigirArea("estoque");
  if (!permite(u.perfil, "est.estoque", "ver")) notFound();
  const lista = await entregasPendentes(u);
  const entrega = permite(u.perfil, "est.estoque", "entregar");
  return (
    <>
      <PageHead titulo="Entregas a confirmar" kicker="Requisições aprovadas com atendimento pelo almoxarifado" />
      {lista.length === 0 ? <Vazio titulo="Nenhuma entrega pendente" /> : (
        <div className="card table-wrap">
          <Acervo><table>
            <thead><tr><th>Requisição</th><th>Item</th><th>Local</th><th className="num">Quantidade</th><th className="num">Físico no local</th><th>Necessidade</th><th>{entrega ? "Entregar a" : ""}</th></tr></thead>
            <tbody>
              {lista.map((e) => (
                <tr key={e.id}>
                  <td style={{ whiteSpace: "nowrap" }}><Link href={`/compras/requisicoes/${e.requisicao_id}`}><strong>{e.numero}</strong></Link><div className="small muted">{e.solicitante} · {PRIORIDADES[e.prioridade as keyof typeof PRIORIDADES]}</div></td>
                  <td className="ellipsis"><span className="small muted">{e.codigo} · </span>{e.item}</td>
                  <td className="small">{e.local}</td>
                  <td className="num"><strong>{qbr(e.quantidade)} {e.unidade}</strong></td>
                  <td className={`num ${e.fisico < e.quantidade ? "neg" : ""}`}>{qbr(e.fisico)}</td>
                  <td>{data(e.data_necessidade)}</td>
                  <td>{entrega && <ConfirmarEntrega reservaId={e.id} chave={randomUUID()} sugestao={e.solicitante} />}</td>
                </tr>
              ))}
            </tbody>
          </table></Acervo>
        </div>
      )}
    </>
  );
}
