import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead } from "@/components/ui";
import { exigirLogin } from "@/server/auth";
import { acessaPerfil, diretorio } from "@/server/perfil-atleta";
import { podeFut } from "@/server/futebol/elenco";
import "./perfil.css";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const u = await exigirLogin();
  if (!acessaPerfil(u.perfil)) notFound();
  const q = (await searchParams).q ?? "",
    lista = await diretorio(u, q);
  return (
    <>
      <PageHead titulo="Atletas do clube" kicker="Elenco integrado">
        {podeFut(u, "cadastrar") && (
          <Link className="btn" href="/elenco">
            Cadastrar ou editar atleta
          </Link>
        )}
      </PageHead>
      <form className="toolbar">
        <label>
          Nome do atleta
          <input name="q" defaultValue={q} />
        </label>
        <button className="btn">Buscar</button>
      </form>
      <div className="at-grade">
        {lista.map((a) => (
          <Link key={a.id} className="card at-pessoa" href={"/atletas/" + a.id}>
            <span>{a.numero ?? "·"}</span>
            <div>
              <strong>{a.nome}</strong>
              <p>
                {a.posicao ?? "Posição a definir"} · {a.equipe}
                {!a.ativo ? " · Inativo" : ""}
              </p>
            </div>
          </Link>
        ))}
      </div>
      {!lista.length && <p>Nenhum atleta encontrado para este acesso.</p>}
    </>
  );
}
