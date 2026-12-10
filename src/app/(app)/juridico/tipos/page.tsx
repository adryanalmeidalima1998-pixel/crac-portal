import { notFound } from "next/navigation";
import { PageHead } from "@/components/ui";
import { TipoForm } from "@/components/contrato-acoes";
import { exigirArea } from "@/server/auth";
import { query } from "@/server/db";
import { listarTipos } from "@/server/juridico/contratos";

export const metadata = { title: "Tipos de contrato" };
const MOD: Record<string, string> = { comercial: "Comercial", patrimonio: "Patrimônio", futebol: "Futebol", administrativo: "Administrativo" };

/** Regras financeiras de cada tipo: quando ativa, o que o aditivo faz com as parcelas e a natureza/centro padrão. */
export default async function Tipos() {
  const u = await exigirArea("juridico");
  if (u.perfil !== "admin" && u.perfil !== "presidencia") notFound();
  const [tipos, naturezas, centros] = await Promise.all([
    listarTipos(),
    query<{ id: string; nome: string; tipo: string }>("SELECT id, nome, tipo FROM categorias WHERE ativo AND tipo IN ('receita','despesa') ORDER BY nome"),
    query<{ id: string; nome: string }>("SELECT id, nome FROM centros_custo WHERE ativo ORDER BY nome"),
  ]);
  return (
    <>
      <PageHead titulo="Tipos de contrato" kicker="Regras do clube para a ativação financeira e os aditivos" />
      <div className="stack">
        {tipos.map((t) => (
          <div key={t.id} className="card stack">
            <div className="card-head"><h2>{t.nome}</h2><span className="card-note">{t.financeiro === "receber" ? "A receber" : t.financeiro === "pagar" ? "A pagar" : "Sem financeiro"} · módulo {MOD[t.modulo]} · clube como {t.papel_clube}</span></div>
            <TipoForm t={t} naturezas={naturezas} centros={centros} />
          </div>
        ))}
      </div>
    </>
  );
}
