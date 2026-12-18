import { Acervo } from "@/components/acervo";
import Link from "next/link";
import { PageHead } from "@/components/ui";
import { MODULO_DA_ACAO, moduloDe } from "@/lib/configuracao";
import { exigirConfig, PERFIS, type Perfil } from "@/server/auth";
import { consultarAuditoria, FiltroAuditoria, usuariosAuditoria } from "@/server/configuracao";

export const metadata = { title: "Auditoria" };

const resumo = (d: Record<string, unknown>) => {
  const s = JSON.stringify(d ?? {});
  return s === "{}" ? "" : s.length > 220 ? `${s.slice(0, 220)}...` : s;
};

export default async function Auditoria({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const u = await exigirConfig("auditoria");
  const sp = await searchParams;
  const f = FiltroAuditoria.parse(sp);
  const [r, usuarios] = await Promise.all([consultarAuditoria(u, f), usuariosAuditoria()]);
  const qs = (extra: Record<string, string | number>) => new URLSearchParams(Object.entries({ ...f, ...extra }).filter(([, v]) => v !== undefined && v !== "").map(([k, v]) => [k, String(v)])).toString();
  return (
    <>
      <PageHead titulo="Auditoria" kicker={`Quem fez o quê, quando e de onde · ${r.total.toLocaleString("pt-BR")} registro(s)`}>
        <a className="btn btn-ghost" href={`/api/configuracoes/auditoria?${qs({})}`}>Exportar Excel</a>
      </PageHead>
      <form className="card toolbar no-print" style={{ marginBottom: 14, padding: 12 }} action="/configuracoes/auditoria">
        <label>De<input type="date" name="de" defaultValue={f.de} /></label>
        <label>Até<input type="date" name="ate" defaultValue={f.ate} /></label>
        <label>Usuário<select name="usuario" defaultValue={f.usuario ?? ""}><option value="">Todos</option>{usuarios.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}</select></label>
        <label>Módulo<select name="modulo" defaultValue={f.modulo ?? ""}><option value="">Todos</option>{Object.keys(MODULO_DA_ACAO).map((m) => <option key={m}>{m}</option>)}</select></label>
        <label>Texto<input name="q" defaultValue={f.q} placeholder="Número, ação ou detalhe" maxLength={120} /></label>
        <button className="btn btn-dark btn-sm">Filtrar</button>
      </form>
      <div className="card table-wrap">
        <Acervo><table>
          <thead><tr><th>Quando</th><th>Usuário</th><th>Módulo</th><th>Ação</th><th>Documento</th><th>Detalhes</th></tr></thead>
          <tbody>
            {r.linhas.map((l) => (
              <tr key={l.id}>
                <td className="small">{l.quando}</td>
                <td className="small">{l.usuario ?? "sistema"}{l.perfil && <div className="muted">{PERFIS[l.perfil as Perfil] ?? l.perfil}</div>}</td>
                <td className="small">{moduloDe(l.acao)}</td><td className="small"><code>{l.acao}</code></td><td className="small">{l.alvo ?? "-"}</td>
                <td className="small muted" style={{ maxWidth: 420, wordBreak: "break-word" }}>{resumo(l.detalhes)}</td>
              </tr>
            ))}
            {!r.linhas.length && <tr><td colSpan={6} className="muted small">Nada encontrado com esses filtros.</td></tr>}
          </tbody>
        </table></Acervo>
      </div>
      {r.paginas > 1 && (
        <div className="toolbar" style={{ marginTop: 12 }}>
          {r.pagina > 1 && <Link className="btn btn-ghost btn-sm" href={`/configuracoes/auditoria?${qs({ pagina: r.pagina - 1 })}`}>Anterior</Link>}
          <span className="small muted">Página {r.pagina} de {r.paginas}</span>
          {r.pagina < r.paginas && <Link className="btn btn-ghost btn-sm" href={`/configuracoes/auditoria?${qs({ pagina: r.pagina + 1 })}`}>Próxima</Link>}
        </div>
      )}
    </>
  );
}
