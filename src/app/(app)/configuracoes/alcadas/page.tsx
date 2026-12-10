import { PageHead } from "@/components/ui";
import { AlcadaForm, RegrasCompraForm } from "@/components/estoque-forms";
import { moeda } from "@/lib/format";
import { exigirArea, PERFIS } from "@/server/auth";
import { query } from "@/server/db";
import { alcadasAtivas } from "@/server/compras/requisicoes";
import { naturezaPadrao, parametrosCompra } from "@/server/compras/pedidos";
import { naturezasDespesa } from "@/server/compras/recebimentos";

export const metadata = { title: "Alçadas de compras" };

/** Quem aprova requisições de compra, até quanto e em quais centros de custo. Ninguém aprova a própria requisição. */
export default async function Alcadas() {
  await exigirArea("usuarios", "editar");
  const [lista, usuarios, centros, regras, naturezas, natureza] = await Promise.all([
    alcadasAtivas(),
    query<{ id: string; nome: string }>("SELECT id, nome FROM usuarios WHERE ativo ORDER BY nome"),
    query<{ id: string; nome: string }>("SELECT id, nome FROM centros_custo WHERE ativo ORDER BY nome"),
    parametrosCompra(),
    naturezasDespesa(),
    naturezaPadrao(),
  ]);
  const perfis = Object.entries(PERFIS).filter(([k]) => k !== "administrativo") as [string, string][];
  return (
    <>
      <PageHead titulo="Alçadas e regras de compras" kicker="Quem aprova requisições e pedidos, até quanto, e as regras de cotação" />
      <div className="card stack" style={{ marginBottom: 14 }}>
        <h2>Regras de cotação e pedido direto</h2>
        <RegrasCompraForm r={regras} naturezas={naturezas} natureza={natureza} />
      </div>
      <p className="alert alert-info" style={{ marginBottom: 14 }}>
        Requisição e pedido só são aprovados por quem tem alçada (do documento) que cubra o valor e o centro de custo dos itens.
        Ninguém aprova a própria requisição nem o pedido que montou. Na requisição conta só a parte a comprar; no pedido, o total com frete e descontos.
      </p>
      <details className="card acao" style={{ marginBottom: 14 }}><summary className="btn btn-sm">Nova alçada</summary>
        <AlcadaForm a={null} perfis={perfis} usuarios={usuarios} centros={centros} />
      </details>
      <div className="stack">
        {lista.map((a) => (
          <details key={a.id} className="card acao">
            <summary style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
              <strong>{a.nome}</strong>
              <span className="small muted">{a.perfil ? `Perfil ${PERFIS[a.perfil as keyof typeof PERFIS] ?? a.perfil}` : a.usuario} · {a.valor_maximo == null ? "sem limite" : `até ${moeda(a.valor_maximo)}`} · {a.centro ?? "todos os centros"} · {a.documentos.map((d) => (d === "pedido" ? "pedidos" : "requisições")).join(" e ")}</span>
              {!a.ativo && <span className="badge badge-muted">Inativa</span>}
            </summary>
            <AlcadaForm a={a} perfis={perfis} usuarios={usuarios} centros={centros} />
          </details>
        ))}
      </div>
    </>
  );
}
