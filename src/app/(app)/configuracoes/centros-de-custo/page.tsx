import { PageHead } from "@/components/ui";
import { DepartamentoForm } from "@/components/departamento-form";
import { CentroForm } from "@/components/config-forms";
import { exigirConfig } from "@/server/auth";
import { listarCentros, listarEntidades,departamentosDoUsuario,historicoCentroDepartamento } from "@/server/cadastros";

export const metadata = { title: "Centros de custo" };
export default async function Centros() {
  const u = await exigirConfig("centros");
  const [centros, entidades,departamentos,historico] = await Promise.all([listarCentros(u, true), listarEntidades(u),departamentosDoUsuario(u),historicoCentroDepartamento(u)]);
  return (
    <>
      <PageHead titulo="Centros de custo" kicker="Toda receita e despesa pertence a um centro de custo" />
      <section className="card stack"><h2>Organização departamental</h2><p className="small muted">Departamentos distintos de centro de custo e de entidade fiscal. Mapeamentos de vigência são prospectivos; não reclassificam lançamentos anteriores.</p><div className="toolbar">{departamentos.map(d=><span key={d.id} className="badge">{d.codigo} · {d.nome}</span>)}</div></section><details className="card acao" style={{ marginBottom: 14 }}><summary className="btn btn-sm">Novo centro de custo</summary><CentroForm c={null} entidades={entidades} /></details>
      <div className="stack">
        {centros.map((c) => (
          <details key={c.id} className="card acao">
            <summary style={{ display: "flex", gap: 10, alignItems: "center", width: "100%" }}>
              <strong>{c.nome}</strong> <span className="small muted">{c.codigo ?? ""}{c.entidade ? ` · ${c.entidade}` : ""}</span>
              {!c.ativo && <span className="badge badge-muted">Inativo</span>}
            </summary>
            <CentroForm c={c} entidades={entidades} /><h3>Mapeamento por vigência</h3>{historico.filter(h=>h.centro_id===c.id).map(h=><p key={h.inicio} className="small">{h.nome} · {h.inicio} até {h.fim??"em aberto"} · {h.motivo}</p>)}<DepartamentoForm centro={c.id} departamentos={departamentos.filter(d=>!d.entidade_id||d.entidade_id===c.entidade_id)}/>
          </details>
        ))}
      </div>
    </>
  );
}
