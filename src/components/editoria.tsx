import { exigirLogin } from "@/server/auth";
import { idsEntidades } from "@/server/entidades";
import { query } from "@/server/db";
import { notFound } from "next/navigation";
import Link from "next/link";
import { PageHead } from "./ui";
export async function Editoria({ tv }: { tv: boolean }) {
  const u = await exigirLogin();
  if (!["admin", "presidencia", "comercial"].includes(u.perfil)) notFound();
  const rows = await query(
    `SELECT c.titulo,c.versao,c.status,c.previsto,c.canal,c.evidencia FROM com_conteudos c WHERE c.entidade_id=ANY($1::uuid[]) AND (c.canal='crac_tv')=$2 AND ($3 OR c.criado_por=$4 OR c.responsavel_id=$4 OR EXISTS(SELECT 1 FROM gov_designacoes g WHERE g.entidade=c.entidade_id AND g.usuario=$4 AND g.funcao=$5 AND g.revogada IS NULL AND current_date BETWEEN g.inicio AND g.fim)) ORDER BY c.previsto DESC`,
    [
      await idsEntidades(u),
      tv,
      u.perfil !== "comercial",
      u.id,
      tv ? "crac_tv" : "marketing",
    ],
  );
  return (
    <main className="stack dossies">
      <PageHead
        titulo={tv ? "CRAC TV" : "Marketing"}
        kicker={
          tv
            ? "Roteiros, entrevistas e entregas"
            : "Campanhas e calendário editorial"
        }
      />
      <div className="toolbar">
        <Link href={tv?"/comercial/propriedades?canal=TV":"/comercial/propriedades"}>Propriedades e cotas</Link>
        <Link href="/comercial/comunicacao">Calendário e aprovação</Link>
        {u.perfil !== "admin" && (
          <Link href="/processos?tipo=imprensa">Ficha de imprensa</Link>
        )}
      </div>
      <section className="card">
        <h2>
          {rows.filter((r) => r.status === "revisao").length} em revisão ·{" "}
          {rows.filter((r) => r.status === "publicado" && r.evidencia).length}{" "}
          publicações comprovadas
        </h2>
        {rows.map((r, i) => (
          <details key={i}>
            <summary>
              {r.titulo} · {r.status}
            </summary>
            {r.canal} · {r.previsto.toLocaleString("pt-BR")} · v{r.versao}
            <p>{r.evidencia}</p>
          </details>
        ))}
      </section>
    </main>
  );
}
