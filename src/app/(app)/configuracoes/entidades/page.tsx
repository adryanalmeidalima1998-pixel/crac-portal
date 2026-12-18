import { Acervo } from "@/components/acervo";
import { PageHead } from "@/components/ui";
import { EntidadeForm } from "@/components/config-forms";
import { PERFIS, exigirConfig } from "@/server/auth";
import { acessosEntidades, listarEntidades } from "@/server/cadastros";
import { acessoEntidadeAction } from "@/server/actions/cadastros";
import { query } from "@/server/db";

export const metadata = { title: "Entidades" };

/** Entidades donas dos documentos e quem enxerga cada uma. */
export default async function Entidades() {
  const u = await exigirConfig("entidades");
  const [entidades, acessos, usuarios] = await Promise.all([
    listarEntidades(u), acessosEntidades(),
    query<{ id: string; nome: string; perfil: keyof typeof PERFIS }>("SELECT id, nome, perfil FROM usuarios WHERE ativo ORDER BY nome"),
  ]);
  const tem = new Set(acessos.map((a) => `${a.usuario_id}:${a.entidade_id}`));
  return (
    <>
      <PageHead titulo="Entidades" kicker="A quem pertence cada documento e quem enxerga cada entidade" />
      <p className="alert alert-info" style={{ marginBottom: 14 }}>
        A CRAC Propriedades não foi criada: ela só entra como entidade quando o clube confirmar se é uma pessoa jurídica separada, com o CNPJ real.
        Não use CNPJ de teste em produção.
      </p>
      <div className="stack">
        {entidades.map((e) => (
          <div key={e.id} className="card stack">
            <div className="card-head">
              <h2>{e.nome_curto} · {e.nome}</h2>
              <span className="card-note">{e.cnpj ? `CNPJ ${e.cnpj}` : "CNPJ não informado"} · {e.titulos} título(s)</span>
            </div>
            <EntidadeForm e={e} />
            <div className="table-wrap">
              <Acervo><table>
                <thead><tr><th>Usuário</th><th>Perfil</th><th>Acesso a {e.nome_curto}</th></tr></thead>
                <tbody>
                  {usuarios.map((x) => (
                    <tr key={x.id}>
                      <td>{x.nome}</td>
                      <td className="small">{PERFIS[x.perfil]}</td>
                      <td>
                        {x.perfil === "admin" ? <span className="small muted">Administrador vê todas</span> : (
                          <form action={acessoEntidadeAction} className="toolbar">
                            <input type="hidden" name="usuario_id" value={x.id} />
                            <input type="hidden" name="entidade_id" value={e.id} />
                            <input type="hidden" name="liberar" value={tem.has(`${x.id}:${e.id}`) ? "0" : "1"} />
                            {tem.has(`${x.id}:${e.id}`) ? <><span className="badge badge-ok">Liberado</span><button className="btn btn-ghost btn-sm">Retirar</button></> : <button className="btn btn-ghost btn-sm">Liberar</button>}
                          </form>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table></Acervo>
            </div>
          </div>
        ))}
        <details className="card acao"><summary className="btn btn-ghost btn-sm">Nova entidade</summary><EntidadeForm e={null} /></details>
      </div>
    </>
  );
}
