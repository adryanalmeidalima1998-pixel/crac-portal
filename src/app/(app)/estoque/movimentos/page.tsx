import { Acervo } from "@/components/acervo";
import { AtletaLink } from "@/components/atleta-link";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead, Vazio } from "@/components/ui";
import { data } from "@/lib/format";
import { DESTINOS, ORIGEM_MOV, TIPO_MOV, entra, type Destino } from "@/lib/estoque/regras";
import { permite } from "@/lib/permissoes";
import { exigirArea } from "@/server/auth";
import { consultarMovimentos, listarLocais } from "@/server/estoque";
import { query } from "@/server/db";

export const metadata = { title: "Movimentações de estoque" };
const qbr = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 3 });

/** Livro de entradas e saídas: nada é apagado; correção é estorno (movimento oposto ligado ao original). */
export default async function Movimentos({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const u = await exigirArea("estoque");
  if (!permite(u.perfil, "est.estoque", "ver")) notFound();
  const sp = await searchParams;
  const [lista, locais, itens] = await Promise.all([
    consultarMovimentos(u, { item: sp.item, local: sp.local, tipo: sp.tipo, origem: sp.origem, de: sp.de, ate: sp.ate, q: sp.q }),
    listarLocais(),
    query<{ id: string; codigo: string; descricao: string }>("SELECT id, codigo, descricao FROM est_itens ORDER BY codigo"),
  ]);
  return (
    <>
      <PageHead titulo="Movimentações" kicker="Entradas, saídas e estornos, com origem e destino" />
      <form className="card toolbar no-print" style={{ marginBottom: 14, padding: 12 }}>
        <input name="q" placeholder="Nº, item, lote, documento, destino" defaultValue={sp.q ?? ""} aria-label="Buscar" style={{ minWidth: 220 }} />
        <select name="item" defaultValue={sp.item ?? ""} aria-label="Item"><option value="">Todos os itens</option>{itens.map((i) => <option key={i.id} value={i.id}>{i.codigo} · {i.descricao}</option>)}</select>
        <select name="local" defaultValue={sp.local ?? ""} aria-label="Local"><option value="">Todos os locais</option>{locais.map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}</select>
        <select name="tipo" defaultValue={sp.tipo ?? ""} aria-label="Sentido"><option value="">Entradas e saídas</option><option value="entradas">Só entradas</option><option value="saidas">Só saídas</option></select>
        <select name="origem" defaultValue={sp.origem ?? ""} aria-label="Origem"><option value="">Toda origem</option>{Object.entries(ORIGEM_MOV).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <label style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>De<input type="date" name="de" defaultValue={sp.de ?? ""} /></label>
        <label style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>a<input type="date" name="ate" defaultValue={sp.ate ?? ""} /></label>
        <button className="btn btn-dark btn-sm">Filtrar</button>
        <Link className="btn btn-ghost btn-sm" href="/estoque/movimentos">Limpar</Link>
      </form>
      {lista.length === 0 ? <Vazio titulo="Nenhum movimento" /> : (
        <div className="card table-wrap">
          <Acervo><table>
            <thead><tr><th>Nº</th><th>Data</th><th>Tipo</th><th>Item</th><th>Local</th><th className="num">Quantidade</th><th>Origem / destino</th><th>Usuário</th></tr></thead>
            <tbody>
              {lista.map((m) => (
                <tr key={m.id}>
                  <td style={{ whiteSpace: "nowrap" }}><Link href={`/estoque/movimentos/${m.id}`}><strong>{m.numero}</strong></Link>{m.estornado_por_numero && <div><span className="badge badge-muted">Estornado</span></div>}</td>
                  <td>{data(m.data_movimento)}</td>
                  <td><span className={`badge ${entra(m.tipo) ? "badge-ok" : "badge-alerta"}`}>{TIPO_MOV[m.tipo]}</span></td>
                  <td className="ellipsis"><span className="small muted">{m.codigo} · </span>{m.item}{m.lote && <div className="small muted">lote {m.lote}{m.validade ? ` · val. ${data(m.validade)}` : ""}</div>}</td>
                  <td className="small">{m.local}</td>
                  <td className="num">{entra(m.tipo) ? "+" : "-"}{qbr(m.quantidade)} {m.unidade}</td>
                  <td className="small">
                    {ORIGEM_MOV[m.origem_tipo]}
                    {m.recebimento && ` · ${m.recebimento} (${m.pedido})`}
                    {m.requisicao_origem && ` · ${m.requisicao_origem}`}
                    {m.estorno_de_numero && ` de ${m.estorno_de_numero}`}
                    {m.destino_tipo && <div className="muted">{DESTINOS[m.destino_tipo as Destino] ?? "Atleta"}: {m.destino_centro ?? m.destino_requisicao ?? <AtletaLink id={m.atleta_id}>{m.destino_descricao}</AtletaLink>}</div>}
                  </td>
                  <td className="small">{m.usuario ?? "-"}</td>
                </tr>
              ))}
            </tbody>
          </table></Acervo>
        </div>
      )}
    </>
  );
}
