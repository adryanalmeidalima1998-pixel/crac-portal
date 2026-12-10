import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead } from "@/components/ui";
import { ImportarGpsForm } from "@/components/fisiologia-forms";
import { hojeBR } from "@/lib/periodo";
import { exigirArea } from "@/server/auth";
import { equipesFis, podeFis } from "@/server/fisiologia/comum";
import { previasAbertas } from "@/server/fisiologia/gps";

export const metadata = { title: "Importar GPS" };

export default async function Importar({ searchParams }: { searchParams: Promise<{ ok?: string }> }) {
  const u = await exigirArea("fisiologia", "editar");
  if (!podeFis(u, "importar")) notFound();
  const sp = await searchParams;
  const [equipes, previas] = await Promise.all([equipesFis(u), previasAbertas(u)]);
  return (
    <>
      <PageHead titulo="Importar GPS (Catapult)" kicker="Prévia com os nomes antes de gravar" />
      {sp.ok === "descartada" && <p className="alert alert-success">Prévia descartada.</p>}
      <ImportarGpsForm equipes={equipes.map((e) => ({ id: e.id, nome: e.nome }))} hoje={hojeBR().iso} />
      {previas.filter((p) => p.tipo === "gps").length > 0 && (
        <div className="card stack"><div className="card-head"><h2>Prévias abertas</h2></div>
          <ul>{previas.filter((p) => p.tipo === "gps").map((p) => <li key={p.id}><Link href={`/fisiologia/importar/${p.id}`}>{p.arquivo_nome ?? "arquivo"}</Link> <span className="small muted">{p.criado_em}</span></li>)}</ul>
        </div>
      )}
      <p className="small muted">O mesmo arquivo não entra duas vezes: o portal reconhece o conteúdo, mesmo com outro nome, e aponta a sessão que já existe.</p>
    </>
  );
}
