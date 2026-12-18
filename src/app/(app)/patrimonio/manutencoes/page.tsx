import { Acervo } from "@/components/acervo";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead, Vazio } from "@/components/ui";
import { data, moeda } from "@/lib/format";
import { permite } from "@/lib/permissoes";
import { SITUACOES_MANUTENCAO, TIPOS_MANUTENCAO } from "@/lib/patrimonio/regras";
import { exigirArea } from "@/server/auth";
import { listarManutencoes } from "@/server/patrimonio/manutencoes";

export const metadata = { title: "Ordens de manutenção" };

export default async function Manutencoes({ searchParams }: { searchParams: Promise<{ situacao?: string; minhas?: string; atrasadas?: string; q?: string }> }) {
  const u = await exigirArea("patrimonio");
  if (!permite(u.perfil, "pat.patrimonio", "ver")) notFound();
  const sp = await searchParams;
  const l = await listarManutencoes(u, { situacao: sp.situacao, minhas: sp.minhas === "1", atrasadas: sp.atrasadas === "1", q: sp.q });
  return (
    <>
      <PageHead titulo="Ordens de manutenção" kicker="Responsável, situação, prazo e custo previsto; o custo efetivo vem da compra">
        {permite(u.perfil, "pat.patrimonio", "manutencao") && <Link className="btn" href="/patrimonio/manutencoes/nova">Abrir ordem</Link>}
      </PageHead>
      <form className="card toolbar no-print" style={{ marginBottom: 14, padding: 12 }}>
        <input name="q" placeholder="Número, título, local ou bem" defaultValue={sp.q ?? ""} aria-label="Buscar" />
        <select name="situacao" defaultValue={sp.situacao ?? "abertas"} aria-label="Situação">
          <option value="abertas">Abertas</option><option value="todas">Todas</option>
          {Object.entries(SITUACOES_MANUTENCAO).map(([k, v]) => <option key={k} value={k}>{v.nome}</option>)}
        </select>
        <label style={{ flexDirection: "row", alignItems: "center", gap: 6 }}><input type="checkbox" name="minhas" value="1" defaultChecked={sp.minhas === "1"} /> Sou responsável</label>
        <label style={{ flexDirection: "row", alignItems: "center", gap: 6 }}><input type="checkbox" name="atrasadas" value="1" defaultChecked={sp.atrasadas === "1"} /> Só atrasadas</label>
        <button className="btn btn-dark btn-sm">Filtrar</button>
      </form>
      {l.length === 0 ? <Vazio titulo="Nenhuma ordem encontrada" /> : (
        <div className="card table-wrap">
          <Acervo><table>
            <thead><tr><th>Ordem</th><th>Local ou bem</th><th>Tipo</th><th>Responsável</th><th>Prazo</th><th>Situação</th><th className="num">Previsto</th><th className="num">Requisições</th></tr></thead>
            <tbody>{l.map((m) => (
              <tr key={m.id}>
                <td><Link href={`/patrimonio/manutencoes/${m.id}`}>{m.numero}</Link><div className="small">{m.titulo}</div></td>
                <td className="small">{m.local ?? "-"}</td>
                <td>{TIPOS_MANUTENCAO[m.tipo]}{m.prioridade === "urgente" || m.prioridade === "alta" ? <div className="small neg">{m.prioridade}</div> : null}</td>
                <td className="small">{m.responsavel}</td>
                <td className={m.atrasada ? "neg" : undefined}>{data(m.prazo)}{m.atrasada && <div className="small">atrasada</div>}</td>
                <td><span className={`badge ${SITUACOES_MANUTENCAO[m.situacao].badge}`}>{SITUACOES_MANUTENCAO[m.situacao].nome}</span></td>
                <td className="num">{moeda(m.custo_previsto)}</td><td className="num">{m.requisicoes || "-"}</td>
              </tr>
            ))}</tbody>
          </table></Acervo>
        </div>
      )}
    </>
  );
}
