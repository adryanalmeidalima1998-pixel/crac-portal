import { PageHead } from "@/components/ui";
import { AlcadaForm } from "@/components/estoque-forms";
import { moeda } from "@/lib/format";
import { exigirArea, PERFIS } from "@/server/auth";
import { query } from "@/server/db";
import { alcadasAtivas } from "@/server/compras/requisicoes";

export const metadata = { title: "Alçadas de compras" };

/** Quem aprova requisições de compra, até quanto e em quais centros de custo. Ninguém aprova a própria requisição. */
export default async function Alcadas() {
  await exigirArea("usuarios", "editar");
  const [lista, usuarios, centros] = await Promise.all([
    alcadasAtivas(),
    query<{ id: string; nome: string }>("SELECT id, nome FROM usuarios WHERE ativo ORDER BY nome"),
    query<{ id: string; nome: string }>("SELECT id, nome FROM centros_custo WHERE ativo ORDER BY nome"),
  ]);
  const perfis = Object.entries(PERFIS).filter(([k]) => k !== "administrativo") as [string, string][];
  return (
    <>
      <PageHead titulo="Alçadas de compras" kicker="Teto de aprovação por perfil ou por pessoa" />
      <p className="alert alert-info" style={{ marginBottom: 14 }}>
        Uma requisição só pode ser aprovada por quem tem alçada que cubra o valor a comprar e o centro de custo dos itens.
        Ninguém aprova a própria requisição. O valor considerado é só a parte a comprar (o que sai do almoxarifado não conta).
      </p>
      <details className="card acao" style={{ marginBottom: 14 }}><summary className="btn btn-sm">Nova alçada</summary>
        <AlcadaForm a={null} perfis={perfis} usuarios={usuarios} centros={centros} />
      </details>
      <div className="stack">
        {lista.map((a) => (
          <details key={a.id} className="card acao">
            <summary style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
              <strong>{a.nome}</strong>
              <span className="small muted">{a.perfil ? `Perfil ${PERFIS[a.perfil as keyof typeof PERFIS] ?? a.perfil}` : a.usuario} · {a.valor_maximo == null ? "sem limite" : `até ${moeda(a.valor_maximo)}`} · {a.centro ?? "todos os centros"}</span>
              {!a.ativo && <span className="badge badge-muted">Inativa</span>}
            </summary>
            <AlcadaForm a={a} perfis={perfis} usuarios={usuarios} centros={centros} />
          </details>
        ))}
      </div>
    </>
  );
}
