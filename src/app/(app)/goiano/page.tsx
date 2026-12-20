import Link from "next/link";
import { consultaEstudo } from "@/server/estudo-goiano";
import { notFound } from "next/navigation";
import { exigirLogin } from "@/server/auth";
import { revisoes } from "@/server/previsao";
import Editor from "./editor";
export default async function Goiano() {
  const u = await exigirLogin(),
    lista = await revisoes(u);
  if (!lista.length) notFound();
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
