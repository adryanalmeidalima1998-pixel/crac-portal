import { Convites } from "@/components/convites";
import { pendentes } from "@/server/convites";
import { rotinaDisponivel } from "@/server/esquema-rotina";
import { restritos } from "@/lib/permissoes";
import { LoteAcessos } from "@/components/lote-acessos";
import { Acervo } from "@/components/acervo";
import { PageHead } from "@/components/ui";
import {
  NovaSenha,
  NovoUsuario,
  RevisarUsuario,
} from "@/components/usuarios-forms";
import { exigirConfig, PERFIS, type Perfil } from "@/server/auth";
import { ativarAction } from "@/server/actions/usuarios";
import { query } from "@/server/db";

export const metadata = { title: "Usuários" };

export default async function Usuarios() {
  const eu = await exigirConfig("usuarios");
  const pronto = await rotinaDisponivel();
  const perfis = pronto
    ? PERFIS
    : Object.fromEntries(
        Object.entries(PERFIS).filter(([k]) => !restritos.includes(k)),
      );
  const entidades = await query<{ id: string; nome: string }>(
    "SELECT id,nome_curto nome FROM entidades WHERE ativa ORDER BY nome_curto",
  );
  const equipes = await query<{
    id: string;
    nome: string;
    usuario_id: string;
    vinculada: boolean;
  }>(
    `SELECT q.id,q.nome,ue.usuario_id,a.usuario IS NOT NULL vinculada FROM fut_equipes q JOIN usuario_entidades ue ON ue.entidade_id=q.entidade_id LEFT JOIN dm_equipes_autorizadas a ON a.usuario=ue.usuario_id AND a.equipe=q.id WHERE q.ativa ORDER BY q.nome`,
  );
  const fila = await pendentes(eu);
  const grupos = await query<{id:string;nome:string;entidade:string}>("SELECT id,nome,entidade_id entidade FROM fut_equipes WHERE ativa ORDER BY nome");
  const lista = await query<{
    entidades: string;
    id: string;
    nome: string;
    email: string;
    perfil: Perfil;
    ativo: boolean;
    trocar_senha: boolean;
  }>(
    "SELECT (SELECT string_agg(e.nome_curto,', ') FROM usuario_entidades ue JOIN entidades e ON e.id=ue.entidade_id WHERE ue.usuario_id=usuarios.id) entidades,id, nome, email, perfil, ativo, trocar_senha FROM usuarios WHERE senha_hash NOT LIKE 'convite1:%' ORDER BY ativo DESC, nome",
  );
  return (
    <>
      <PageHead
        titulo="Usuários"
        kicker="Quem acessa o portal e com qual perfil"
      />
      <div className="stack">
        <Convites fila={fila} grupos={grupos} entidades={entidades} perfis={perfis}/>
        <details className="nova-pessoa">
          <summary>Novo usuário</summary>
          <NovoUsuario entidades={entidades} perfis={perfis} />
        </details>
        {pronto ? (
          <LoteAcessos perfis={PERFIS} />
        ) : (
          <p>
            Os cinco perfis de Rotina e a importação de contas aguardam a
            atualização 061 do banco. Os demais perfis seguem disponíveis.
          </p>
        )}
        <div className="card table-wrap">
          <Acervo>
            <table>
              <thead>
                <tr>
                  <th>Nome</th>
                  <th>E-mail</th>
                  <th>Perfil</th>
                  <th>Situação</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {lista.map((u) => (
                  <tr key={u.id}>
                    <td>{u.nome}</td>
                    <td>{u.email}</td>
                    <td>
                      {PERFIS[u.perfil]}
                      <p>
                        {u.perfil === "admin"
                          ? "Todas as entidades"
                          : u.entidades || "Sem entidade"}
                      </p>
                      {u.id !== eu.id && u.ativo && (
                        <RevisarUsuario
                          id={u.id}
                          atual={u.perfil}
                          perfis={perfis}
                          equipes={equipes.filter((e) => e.usuario_id === u.id)}
                        />
                      )}
                    </td>
                    <td>
                      {!u.ativo ? (
                        <span className="badge badge-muted">Desativado</span>
                      ) : u.trocar_senha ? (
                        <span className="badge badge-atencao">
                          Aguardando 1º acesso
                        </span>
                      ) : (
                        <span className="badge badge-ok">Ativo</span>
                      )}
                    </td>
                    <td
                      className="toolbar"
                      style={{
                        justifyContent: "flex-end",
                        alignItems: "flex-start",
                      }}
                    >
                      {u.id !== eu.id && <NovaSenha id={u.id} />}
                      {u.id !== eu.id && (
                        <form action={ativarAction}>
                          <input type="hidden" name="id" value={u.id} />
                          <button className="btn btn-ghost btn-sm">
                            {u.ativo ? "Desativar" : "Reativar"}
                          </button>
                        </form>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Acervo>
        </div>
      </div>
    </>
  );
}
