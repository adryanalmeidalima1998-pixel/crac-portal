import { Acervo } from "@/components/acervo";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead, Vazio } from "@/components/ui";
import { permite } from "@/lib/permissoes";
import { exigirArea } from "@/server/auth";
import { biblioteca } from "@/server/futebol/programacao";

export const metadata = { title: "Biblioteca de exercícios" };
export default async function Exercicios({ searchParams }: { searchParams: Promise<{ ok?: string; arquivados?: string }> }) {
  const u = await exigirArea("elenco");
  if (!permite(u.perfil, "fut.futebol", "ver")) notFound();
  const sp = await searchParams;
  const l = await biblioteca(u, { arquivados: sp.arquivados === "1" });
  const prog = permite(u.perfil, "fut.futebol", "programar");
  return (
    <>
      <PageHead titulo="Biblioteca de exercícios" kicker="Exercícios de campo e de goleiros, reaproveitados nas sessões">
        {prog && <Link className="btn" href="/futebol/exercicios/novo">Novo exercício</Link>}
        <Link className="btn btn-ghost" href={sp.arquivados === "1" ? "/futebol/exercicios" : "/futebol/exercicios?arquivados=1"}>{sp.arquivados === "1" ? "Esconder arquivados" : "Ver arquivados"}</Link>
      </PageHead>
      {sp.ok && <p className="alert alert-success" style={{ marginBottom: 14 }}>Exercício salvo.</p>}
      {l.length === 0 ? <Vazio titulo="Biblioteca vazia" /> : (
        <div className="card table-wrap"><Acervo><table>
          <thead><tr><th>Exercício</th><th>Tipo</th><th>Categoria</th><th>Momento</th><th className="num">Min</th><th>Equipe</th><th className="num">Usos</th></tr></thead>
          <tbody>{l.map((x) => (
            <tr key={x.id} style={x.arquivado ? { opacity: 0.55 } : undefined}>
              <td>{prog ? <Link href={`/futebol/exercicios/${x.id}`}>{x.titulo}</Link> : x.titulo}{x.favorito && " ★"}{x.objetivo && <div className="small muted">{x.objetivo}</div>}</td>
              <td>{x.tipo === "goleiros" ? "Goleiros" : "Campo"}</td><td>{x.categoria ?? "-"}</td><td className="small">{x.fase ?? "-"}</td><td className="num">{x.minutos ?? "-"}</td>
              <td className="small">{x.equipe ?? "Todas"}</td><td className="num">{x.usos}</td>
            </tr>
          ))}</tbody>
        </table></Acervo></div>
      )}
    </>
  );
}
