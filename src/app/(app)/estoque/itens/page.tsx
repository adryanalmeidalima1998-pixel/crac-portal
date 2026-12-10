import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead, Vazio } from "@/components/ui";
import { NovoItem, NovoMovimento } from "@/components/estoque-forms";
import { moeda } from "@/lib/format";
import { hojeBR } from "@/lib/periodo";
import { permite } from "@/lib/permissoes";
import { exigirArea } from "@/server/auth";
import { listarItens, listarLocais } from "@/server/estoque";

export const metadata = { title: "Itens e saldos" };
const qbr = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 3 });

export default async function Itens({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const u = await exigirArea("estoque");
  if (!permite(u.perfil, "est.estoque", "ver")) notFound();
  const sp = await searchParams;
  const [itens, locais] = await Promise.all([listarItens({ q: sp.q }), listarLocais()]);
  const cadastra = permite(u.perfil, "est.estoque", "cadastrar");
  const movimenta = permite(u.perfil, "est.estoque", "movimentar");
  return (
    <>
      <PageHead titulo="Itens e saldos" kicker="Físico, reservado para requisições aprovadas e disponível, por local" />
      {(cadastra || movimenta) && (
        <div className="grid grid-2" style={{ marginBottom: 14 }}>
          {cadastra && <details className="card acao"><summary className="btn btn-sm">Cadastrar item</summary><NovoItem /></details>}
          {movimenta && itens.length > 0 && (
            <details className="card acao"><summary className="btn btn-ghost btn-sm">Entrada ou ajuste de saldo</summary>
              <NovoMovimento itens={itens.map((i) => ({ id: i.id, nome: `${i.codigo} · ${i.descricao}` }))} locais={locais} chave={randomUUID()} hoje={hojeBR().iso} />
            </details>
          )}
        </div>
      )}
      <form className="card toolbar no-print" style={{ marginBottom: 14, padding: 12 }}>
        <input name="q" placeholder="Código, descrição ou categoria" defaultValue={sp.q ?? ""} style={{ minWidth: 240 }} aria-label="Buscar" />
        <button className="btn btn-dark btn-sm">Filtrar</button>
        <Link className="btn btn-ghost btn-sm" href="/estoque/itens">Limpar</Link>
      </form>
      {itens.length === 0 ? <Vazio titulo="Nenhum item cadastrado" /> : (
        <div className="card table-wrap">
          <table>
            <thead><tr><th>Código</th><th>Item</th><th>Saldo por local</th><th className="num">Físico</th><th className="num">Reservado</th><th className="num">Disponível</th><th className="num">Custo ref.</th></tr></thead>
            <tbody>
              {itens.map((i) => (
                <tr key={i.id}>
                  <td style={{ whiteSpace: "nowrap" }}><strong>{i.codigo}</strong></td>
                  <td className="ellipsis">{i.descricao}<div className="small muted">{[i.categoria, i.unidade].filter(Boolean).join(" · ")}</div></td>
                  <td className="small">{i.locais.length ? i.locais.map((l) => `${l.local}: ${qbr(l.disponivel)}`).join(" · ") : "-"}</td>
                  <td className="num">{qbr(i.fisico)}</td>
                  <td className="num">{i.reservado ? qbr(i.reservado) : "-"}</td>
                  <td className="num"><strong className={i.disponivel <= i.estoque_minimo && i.estoque_minimo > 0 ? "neg" : undefined}>{qbr(i.disponivel)}</strong> {i.unidade}</td>
                  <td className="num">{i.custo_referencia != null ? moeda(i.custo_referencia) : "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
