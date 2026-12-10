import { PageHead } from "@/components/ui";
import { NaturezaForm } from "@/components/config-forms";
import { exigirArea } from "@/server/auth";
import { listarNaturezas } from "@/server/cadastros";

export const metadata = { title: "Naturezas financeiras" };
export default async function Naturezas() {
  const u = await exigirArea("usuarios", "editar");
  const lista = await listarNaturezas(u, true);
  return (
    <>
      <PageHead titulo="Naturezas financeiras" kicker="Classificação de receitas e despesas (as categorias usadas desde a planilha)" />
      <details className="card acao" style={{ marginBottom: 14 }}><summary className="btn btn-sm">Nova natureza</summary><NaturezaForm n={null} /></details>
      <div className="grid grid-2">
        {(["despesa", "receita"] as const).map((tipo) => (
          <div key={tipo} className="stack">
            <h2 className="secao-titulo">{tipo === "despesa" ? "Despesas" : "Receitas"}</h2>
            {lista.filter((n) => n.tipo === tipo).map((n) => (
              <details key={n.id} className="card acao">
                <summary style={{ display: "flex", gap: 10, alignItems: "center" }}>
                  <strong>{n.nome}</strong> <span className="small muted">{[n.codigo, n.grupo].filter(Boolean).join(" · ")}</span>
                  {!n.ativo && <span className="badge badge-muted">Inativa</span>}
                </summary>
                <NaturezaForm n={n} />
              </details>
            ))}
          </div>
        ))}
      </div>
    </>
  );
}
