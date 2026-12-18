import { Acervo } from "@/components/acervo";
import Link from "next/link";
import { PageHead, Vazio } from "@/components/ui";
import { permite } from "@/lib/permissoes";
import { exigirArea } from "@/server/auth";
import { listarImportacoes } from "@/server/comercial/crm";

export const metadata = { title: "Lotes importados" };

export default async function Importacoes() {
  const u = await exigirArea("comercial");
  const lista = await listarImportacoes(u);
  return (
    <>
      <PageHead titulo="Lotes importados" kicker="Cada importação guarda o arquivo original e o resultado de cada linha">
        {permite(u.perfil, "com.crm", "importar") && <Link className="btn" href="/comercial/importar">Importar planilha</Link>}
      </PageHead>
      {lista.length === 0 ? <Vazio titulo="Nenhuma importação ainda" /> : (
        <div className="card table-wrap">
          <Acervo><table>
            <thead><tr><th>Lote</th><th>Arquivo</th><th>Temporada</th><th className="num">Criadas</th><th className="num">Atualizadas</th><th className="num">Sem alteração</th><th className="num">Rejeitadas</th><th>Por</th></tr></thead>
            <tbody>
              {lista.map((i) => (
                <tr key={i.id}>
                  <td><Link href={`/comercial/importacoes/${i.id}`}><strong>{i.numero}</strong></Link><div className="small muted">{i.quando}</div></td>
                  <td className="ellipsis">{i.arquivo}<div className="small muted">sha256 {i.sha256.slice(0, 12)}…</div></td>
                  <td>{i.temporada}</td><td className="num">{i.criadas}</td><td className="num">{i.atualizadas}</td><td className="num">{i.sem_alteracao}</td>
                  <td className={`num ${i.rejeitadas ? "neg" : ""}`}>{i.rejeitadas}</td><td className="small">{i.usuario ?? "-"}</td>
                </tr>
              ))}
            </tbody>
          </table></Acervo>
        </div>
      )}
    </>
  );
}
