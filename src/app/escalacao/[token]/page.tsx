import { notFound } from "next/navigation";
import { escalaLiberada } from "@/server/futebol/operacao";
import { data } from "@/lib/format";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "Escalação oficial · CRAC",
  robots: { index: false, follow: false },
  referrer: "no-referrer" as const,
};
export default async function Page({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const j = await escalaLiberada((await params).token);
  if (!j) notFound();
  return (
    <main
      className="card"
      style={{ maxWidth: 720, margin: "24px auto", padding: 24 }}
    >
      <p>CRAC · Escalação oficial · Versão {j.versao}</p>
      <h1>
        {j.equipe} x {j.adversario}
      </h1>
      <p>
        {[data(j.dia), j.horario, j.competicao].filter(Boolean).join(" · ")}
      </p>
      {(["Titular", "Reserva"] as const).map((p) => (
        <section key={p}>
          <h2>{p === "Titular" ? "Titulares" : "Reservas"}</h2>
          <ul>
            {j.elenco
              .filter((a) => a.papel === p)
              .map((a) => (
                <li key={a.id}>
                  {a.numero != null ? a.numero + " · " : ""}
                  {a.nome}
                  {a.capitao ? " (C)" : ""}
                </li>
              ))}
          </ul>
        </section>
      ))}
    </main>
  );
}
