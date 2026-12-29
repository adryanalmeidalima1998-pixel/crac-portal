import { Acervo } from "@/components/acervo";
import { AtletaLink } from "@/components/atleta-link";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead, Vazio } from "@/components/ui";
import { data } from "@/lib/format";
import { permite } from "@/lib/permissoes";
import { OBJETIVOS } from "@/lib/nutricao/regras";
import { exigirArea } from "@/server/auth";
import { listarAtletas } from "@/server/nutricao/acompanhamento";

export const metadata = { title: "Acompanhamento nutricional" };
export default async function Atletas() {
  const u = await exigirArea("nutricao");
  if (!permite(u.perfil, "nut.nutricao", "individual")) notFound();
  const l = await listarAtletas(u);
  return (
    <>
      <PageHead titulo="Acompanhamento nutricional" kicker="Dados individuais: acesso só dos profissionais da nutrição e da saúde"><Link className="btn btn-primary" href="/nutricao/semana">Refeições do elenco</Link></PageHead>
      {l.length === 0 ? <Vazio titulo="Nenhum atleta no elenco" /> : (
        <div className="card table-wrap"><Acervo><table>
          <thead><tr><th>Atleta</th><th>Posição</th><th>Última avaliação</th><th className="num">Peso</th><th className="num">% gordura</th><th>Plano ativo</th><th>Alertas</th></tr></thead>
          <tbody>{l.map((a) => (
            <tr key={a.id} style={a.ativo ? undefined : { opacity: 0.55 }}>
              <td><AtletaLink id={a.id}>{a.nome}</AtletaLink></td><td>{a.posicao ?? "-"}</td><td><Link href={`/nutricao/atletas/${a.id}`}>{a.ultima_avaliacao ? data(a.ultima_avaliacao) : "Acompanhamento"}</Link></td>
              <td className="num">{a.peso != null ? `${a.peso.toLocaleString("pt-BR")} kg` : "-"}</td><td className="num">{a.gordura != null ? `${a.gordura.toLocaleString("pt-BR")}%` : "-"}</td>
              <td>{a.plano ? OBJETIVOS[a.plano] : <span className="small muted">sem plano</span>}</td>
              <td>{a.hidratacao_alerta && <span className="badge badge-alerta">perda de peso &gt; 2% (7 dias)</span>} {a.dispensacoes_pendentes > 0 && <span className="badge badge-atencao">{a.dispensacoes_pendentes} suplemento(s) a entregar</span>}</td>
            </tr>
          ))}</tbody>
        </table></Acervo></div>
      )}
    </>
  );
}
