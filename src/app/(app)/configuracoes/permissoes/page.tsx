import { PageHead } from "@/components/ui";
import { matrizPermissoes } from "@/lib/configuracao";
import { exigirConfig, PERFIS, type Perfil } from "@/server/auth";
import { query } from "@/server/db";

export const metadata = { title: "Perfis e permissões" };

/**
 * Matriz perfil x módulo e perfil x recurso x ação. É a mesma regra que o servidor usa em cada tela, busca,
 * notificação e exportação (lib/permissoes); mudar uma permissão é mudança de código revisada, não de cadastro.
 */
export default async function Permissoes() {
  await exigirConfig("permissoes");
  const perfis = Object.keys(PERFIS) as Perfil[];
  const m = matrizPermissoes(perfis);
  const qtd = new Map((await query<{ perfil: string; n: number }>("SELECT perfil, COUNT(*)::int n FROM usuarios WHERE ativo GROUP BY 1")).map((r) => [r.perfil, r.n]));
  return (
    <>
      <PageHead titulo="Perfis e permissões" kicker="O que cada perfil vê e faz, por módulo e por ação" />
      <p className="alert alert-info" style={{ marginBottom: 14 }}>As permissões valem em todo lugar: menu, endereço direto, busca, notificações, relatórios e exportações. Para mudar o perfil de alguém, use Usuários. Para mudar o que um perfil pode fazer, peça a alteração ao administrador do portal: ela é feita no código e fica registrada no histórico do repositório.</p>
      <div className="card table-wrap" style={{ marginBottom: 14 }}>
        <div className="card-head"><h2>Módulos</h2><span className="card-note">editar · ler · sem acesso</span></div>
        <table className="matriz">
          <thead><tr><th>Módulo</th>{perfis.map((p) => <th key={p} className="small">{PERFIS[p]}<div className="muted">{qtd.get(p) ?? 0} usuário(s)</div></th>)}</tr></thead>
          <tbody>
            {m.areas.map((a) => (
              <tr key={a.area}><td>{a.nome}</td>{perfis.map((p) => <td key={p} className="small">{a.porPerfil[p] === "editar" ? <span className="badge badge-ok">editar</span> : a.porPerfil[p] === "ler" ? <span className="badge badge-info">ler</span> : <span className="muted">-</span>}</td>)}</tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="card table-wrap">
        <div className="card-head"><h2>Ações por recurso</h2></div>
        <table className="matriz">
          <thead><tr><th>Recurso</th>{perfis.map((p) => <th key={p} className="small">{PERFIS[p]}</th>)}</tr></thead>
          <tbody>
            {m.recursos.map((r) => (
              <tr key={r.recurso}><td>{r.nome}<div className="small muted"><code>{r.recurso}</code></div></td>
                {perfis.map((p) => <td key={p} className="small">{r.porPerfil[p].length ? r.porPerfil[p].join(", ") : <span className="muted">-</span>}</td>)}</tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
