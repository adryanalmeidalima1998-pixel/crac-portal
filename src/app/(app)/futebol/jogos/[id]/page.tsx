import { participantesJogo } from "@/server/futebol/participacoes";
import { ParticipantesJogo } from "@/components/participacao-atletas";
import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead } from "@/components/ui";
import { JogoForm } from "@/components/futebol-forms";
import { data } from "@/lib/format";
import { exigirArea } from "@/server/auth";
import { minhasEquipes } from "@/server/futebol/elenco";
import { obterJogo } from "@/server/futebol/programacao";

export const metadata = { title: "Jogo" };
export default async function Jogo({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string }> }) {
  const u = await exigirArea("elenco");
  const j = await obterJogo(u, (await params).id);
  if (!j) notFound();
  const participantes=j.status==="realizado"?await participantesJogo(u,j.id):null;
  return (
    <>
      <PageHead titulo={`${j.equipe} ${j.mando === "fora" ? "@" : "x"} ${j.adversario}`} kicker={`${data(j.data)}${j.horario ? ` · ${j.horario}` : ""}${j.competicao ? ` · ${j.competicao}` : ""}`}>
        <Link className="btn btn-ghost" href={`/futebol?equipe=${j.equipe_id}&inicio=${j.data}`}>Ver na agenda</Link>
      </PageHead>
      {(await searchParams).ok && <p className="alert alert-success" role="status" style={{ marginBottom: 14 }}>Jogo salvo.</p>}
      {j.pode_editar ? <JogoForm chave={randomUUID()} equipes={await minhasEquipes(u)} inicial={j} /> : <div className="card"><p>{j.local ?? ""} {j.gols_pro != null ? `· ${j.gols_pro} x ${j.gols_contra}` : ""}</p></div>}
      {participantes&&<ParticipantesJogo jogo={j.id} atletas={participantes.atletas} podeEditar={participantes.podeEditar}/>}
    </>
  );
}
