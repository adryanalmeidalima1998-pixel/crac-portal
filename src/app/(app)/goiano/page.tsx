import Link from "next/link";
import { consultaEstudo } from "@/server/estudo-goiano";
import { notFound } from "next/navigation";
import { exigirLogin } from "@/server/auth";
import { revisoes, referenciaGoiano } from "@/server/previsao";
import { moedaCent } from "@/lib/previsao";
import Editor from "./editor";
export default async function Goiano() {
  const u = await exigirLogin(),
    lista = await revisoes(u);
  if (!lista.length) {
    const inicial = await referenciaGoiano(u);
    if (!inicial) notFound();
    return (
      <section className="card stack">
        <h1>Goiano 2027</h1>
        <h2>{moedaCent(inicial.dados.referencia)}</h2>
        <p>
          Previsão inicial da Presidência de 18/12/2026. A gravação de revisões
          aguarda a configuração 058 e a vinculação da entidade CRAC.
        </p>
        <Link href="/financeiro">Voltar ao Financeiro</Link>
      </section>
    );
  }
  const estudo = await consultaEstudo(u);
  return (
    <>
      {u.perfil === "presidencia" && !estudo && (
        <p>Estudos da folha aguardam a migração 060 do banco.</p>
      )}
      {estudo && (
        <Link
          className="btn"
          style={{ marginBottom: 18 }}
          href="/goiano/custos"
        >
          Folha e captação ·{" "}
          {estudo.lista.length ? "Estudo em conferência" : "Abrir simulador"}
        </Link>
      )}
      <Editor
        key={lista[0].versao}
        lista={lista}
        estudo={!!estudo?.lista.length}
        limites={u.perfil !== "financeiro"}
      />
    </>
  );
}
