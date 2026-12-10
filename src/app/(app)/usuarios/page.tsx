import { PageHead } from "@/components/ui";
import { NovaSenha, NovoUsuario } from "@/components/usuarios-forms";
import { exigirConfig, PERFIS, type Perfil } from "@/server/auth";
import { ativarAction } from "@/server/actions/usuarios";
import { query } from "@/server/db";

export const metadata = { title: "Usuários" };

export default async function Usuarios() {
  const eu = await exigirConfig("usuarios");
  const lista = await query<{ id: string; nome: string; email: string; perfil: Perfil; ativo: boolean; trocar_senha: boolean }>(
    "SELECT id, nome, email, perfil, ativo, trocar_senha FROM usuarios ORDER BY ativo DESC, nome",
  );
  return (
    <>
      <PageHead titulo="Usuários" kicker="Quem acessa o portal e com qual perfil" />
      <div className="stack">
        <NovoUsuario />
        <div className="card table-wrap">
          <table>
            <thead><tr><th>Nome</th><th>E-mail</th><th>Perfil</th><th>Situação</th><th /></tr></thead>
            <tbody>
              {lista.map((u) => (
                <tr key={u.id}>
                  <td>{u.nome}</td><td>{u.email}</td><td>{PERFIS[u.perfil]}</td>
                  <td>{!u.ativo ? <span className="badge badge-muted">Desativado</span> : u.trocar_senha ? <span className="badge badge-atencao">Aguardando 1º acesso</span> : <span className="badge badge-ok">Ativo</span>}</td>
                  <td className="toolbar" style={{ justifyContent: "flex-end", alignItems: "flex-start" }}>
                    {u.id !== eu.id && <NovaSenha id={u.id} />}
                    {u.id !== eu.id && <form action={ativarAction}><input type="hidden" name="id" value={u.id} /><button className="btn btn-ghost btn-sm">{u.ativo ? "Desativar" : "Reativar"}</button></form>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
