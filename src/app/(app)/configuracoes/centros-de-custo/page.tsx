import { PageHead } from "@/components/ui";
import { CentroForm } from "@/components/config-forms";
import { exigirArea } from "@/server/auth";
import { listarCentros, listarEntidades } from "@/server/cadastros";

export const metadata = { title: "Centros de custo" };
export default async function Centros() {
  const u = await exigirArea("usuarios", "editar");
  const [centros, entidades] = await Promise.all([listarCentros(u, true), listarEntidades(u)]);
  return (
    <>
      <PageHead titulo="Centros de custo" kicker="Toda receita e despesa pertence a um centro de custo" />
      <details className="card acao" style={{ marginBottom: 14 }}><summary className="btn btn-sm">Novo centro de custo</summary><CentroForm c={null} entidades={entidades} /></details>
      <div className="stack">
        {centros.map((c) => (
          <details key={c.id} className="card acao">
            <summary style={{ display: "flex", gap: 10, alignItems: "center", width: "100%" }}>
              <strong>{c.nome}</strong> <span className="small muted">{c.codigo ?? ""}{c.entidade ? ` · ${c.entidade}` : ""}</span>
              {!c.ativo && <span className="badge badge-muted">Inativo</span>}
            </summary>
            <CentroForm c={c} entidades={entidades} />
          </details>
        ))}
      </div>
    </>
  );
}
