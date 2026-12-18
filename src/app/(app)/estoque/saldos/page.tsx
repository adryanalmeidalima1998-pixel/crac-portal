import { Acervo } from "@/components/acervo";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead, Vazio } from "@/components/ui";
import { data } from "@/lib/format";
import { hojeBR } from "@/lib/periodo";
import { permite } from "@/lib/permissoes";
import { exigirArea } from "@/server/auth";
import { listarLocais, saldosPorLocal } from "@/server/estoque";

export const metadata = { title: "Saldos por item e local" };
const qbr = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 3 });

export default async function Saldos({ searchParams }: { searchParams: Promise<{ q?: string; local?: string; zerados?: string }> }) {
  const u = await exigirArea("estoque");
  if (!permite(u.perfil, "est.estoque", "ver")) notFound();
  const sp = await searchParams;
  const [linhas, locais] = await Promise.all([saldosPorLocal(u, { q: sp.q, local: sp.local, zerados: sp.zerados === "1" }), listarLocais()]);
  const hoje = hojeBR().iso;
  const em30 = new Date(Date.parse(`${hoje}T12:00:00Z`) + 30 * 86400000).toISOString().slice(0, 10);
  const entra = permite(u.perfil, "est.estoque", "movimentar");
  const baixa = permite(u.perfil, "est.estoque", "baixar");
  return (
    <>
      <PageHead titulo="Saldos por item e local" kicker="Físico, reservado para requisições e disponível">
        {entra && <Link className="btn" href="/estoque/entrada">Registrar entrada</Link>}
        {baixa && <Link className="btn btn-ghost" href="/estoque/baixa">Dar baixa</Link>}
      </PageHead>
      <form className="card toolbar no-print" style={{ marginBottom: 14, padding: 12 }}>
        <input name="q" placeholder="Código ou descrição" defaultValue={sp.q ?? ""} aria-label="Buscar" style={{ minWidth: 220 }} />
        <select name="local" defaultValue={sp.local ?? ""} aria-label="Local"><option value="">Todos os locais</option>{locais.map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}</select>
        <label style={{ flexDirection: "row", alignItems: "center", gap: 6 }}><input type="checkbox" name="zerados" value="1" defaultChecked={sp.zerados === "1"} /> Mostrar zerados</label>
        <button className="btn btn-dark btn-sm">Filtrar</button>
        <Link className="btn btn-ghost btn-sm" href="/estoque/saldos">Limpar</Link>
      </form>
      {linhas.length === 0 ? <Vazio titulo="Nenhum saldo" /> : (
        <div className="card table-wrap">
          <Acervo><table>
            <thead><tr><th>Código</th><th>Item</th><th>Local</th><th className="num">Físico</th><th className="num">Reservado</th><th className="num">Disponível</th><th>Validade mais próxima</th><th>Último mov.</th><th></th></tr></thead>
            <tbody>
              {linhas.map((l) => (
                <tr key={`${l.item_id}-${l.local_id}`}>
                  <td style={{ whiteSpace: "nowrap" }}><strong>{l.codigo}</strong></td>
                  <td className="ellipsis">{l.item}</td>
                  <td className="small">{l.local}</td>
                  <td className="num">{qbr(l.fisico)}</td>
                  <td className="num">{l.reservado ? qbr(l.reservado) : "-"}</td>
                  <td className="num"><strong className={l.disponivel <= 0 || (l.estoque_minimo > 0 && l.disponivel <= l.estoque_minimo) ? "neg" : undefined}>{qbr(l.disponivel)}</strong> {l.unidade}</td>
                  <td>{l.validade_proxima ? <span className={l.validade_proxima < hoje ? "badge badge-alerta" : l.validade_proxima <= em30 ? "badge badge-atencao" : ""}>{data(l.validade_proxima)}</span> : "-"}</td>
                  <td className="small">{l.ultimo_mov ? data(l.ultimo_mov) : "-"}</td>
                  <td style={{ whiteSpace: "nowrap" }}>
                    <Link className="small" href={`/estoque/movimentos?item=${l.item_id}&local=${l.local_id}`}>Movimentos</Link>
                    {baixa && l.disponivel > 0 && <> · <Link className="small" href={`/estoque/baixa?item=${l.item_id}&local=${l.local_id}`}>Baixar</Link></>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table></Acervo>
        </div>
      )}
    </>
  );
}
