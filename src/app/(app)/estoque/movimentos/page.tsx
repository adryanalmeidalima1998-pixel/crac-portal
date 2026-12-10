import { notFound } from "next/navigation";
import { PageHead, Vazio } from "@/components/ui";
import { data } from "@/lib/format";
import { permite } from "@/lib/permissoes";
import { exigirArea } from "@/server/auth";
import { listarMovimentos } from "@/server/estoque";

export const metadata = { title: "Movimentações de estoque" };
const TIPO: Record<string, string> = { entrada: "Entrada", saida: "Saída", ajuste_entrada: "Ajuste (+)", ajuste_saida: "Ajuste (-)" };
const ORIGEM: Record<string, string> = { saldo_inicial: "Saldo inicial", inventario: "Inventário", entrega_requisicao: "Entrega de requisição", recebimento_compra: "Recebimento de compra", avulso: "Avulso" };
const qbr = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 3 });

export default async function Movimentos() {
  const u = await exigirArea("estoque");
  if (!permite(u.perfil, "est.estoque", "ver")) notFound();
  const lista = await listarMovimentos();
  return (
    <>
      <PageHead titulo="Movimentações" kicker="Livro de entradas e saídas (nada é apagado; correção é outro movimento)" />
      {lista.length === 0 ? <Vazio titulo="Nenhum movimento ainda" /> : (
        <div className="card table-wrap">
          <table>
            <thead><tr><th>Nº</th><th>Data</th><th>Tipo</th><th>Item</th><th>Local</th><th className="num">Quantidade</th><th>Origem</th><th>Usuário</th></tr></thead>
            <tbody>
              {lista.map((m) => (
                <tr key={m.numero}>
                  <td style={{ whiteSpace: "nowrap" }}>{m.numero}</td>
                  <td>{data(m.data_movimento)}</td>
                  <td><span className={`badge ${m.tipo.includes("saida") ? "badge-alerta" : "badge-ok"}`}>{TIPO[m.tipo]}</span></td>
                  <td className="ellipsis"><span className="small muted">{m.codigo} · </span>{m.item}</td>
                  <td className="small">{m.local}</td>
                  <td className="num">{m.tipo.includes("saida") ? "-" : "+"}{qbr(m.quantidade)} {m.unidade}</td>
                  <td className="small">{ORIGEM[m.origem_tipo]}{m.origem ? ` · ${m.origem}` : ""}{m.observacao && <div className="muted">{m.observacao}</div>}</td>
                  <td className="small">{m.usuario ?? "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
