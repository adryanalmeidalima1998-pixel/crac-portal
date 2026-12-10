import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead } from "@/components/ui";
import { FormAcao, SessaoForm } from "@/components/futebol-forms";
import { data } from "@/lib/format";
import { focoDe } from "@/lib/futebol/microciclo";
import { exigirArea } from "@/server/auth";
import { minhasEquipes } from "@/server/futebol/elenco";
import { biblioteca, obterSessao } from "@/server/futebol/programacao";

export const metadata = { title: "Sessão de treino" };
export default async function Sessao({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string }> }) {
  const u = await exigirArea("elenco");
  const s = await obterSessao(u, (await params).id);
  if (!s) notFound();
  const sp = await searchParams;
  const f = focoDe(s.tipo, s.valencia);
  return (
    <>
      <PageHead titulo={`${s.tipo === "goleiros" ? "Treino de goleiros" : "Treino de campo"} · ${data(s.data)}`} kicker={`${s.equipe}${s.horario ? ` · ${s.horario}` : ""}${f ? ` · ${f.label}` : ""} · ${s.blocos.length} exercício(s), ${s.minutos} min`}>
        <Link className="btn btn-ghost" href={`/futebol?equipe=${s.equipe_id}&inicio=${s.data}`}>Ver na agenda</Link>
      </PageHead>
      {sp.ok && <p className="alert alert-success" role="status" style={{ marginBottom: 14 }}>Sessão salva: ela já aparece na agenda da semana.</p>}
      {s.pode_editar ? (
        <>
          <SessaoForm chave={randomUUID()} equipes={await minhasEquipes(u)} biblioteca={await biblioteca(u)} inicial={s} />
          {s.status !== "realizada" && <div style={{ marginTop: 10 }}><FormAcao campos={{ acao: "excluir_sessao", id: s.id }} perigo inline rotulo="Excluir sessão" confirmar="Excluir esta sessão e os exercícios dela?" /></div>}
        </>
      ) : (
        <div className="card stack">
          {s.objetivo && <p><strong>Objetivo:</strong> {s.objetivo}</p>}
          <ol>{s.blocos.map((b, i) => <li key={i}><strong>{b.titulo}</strong>{b.minutos ? ` (${b.minutos} min)` : ""}{b.descricao ? <div className="small">{b.descricao}</div> : null}</li>)}</ol>
        </div>
      )}
    </>
  );
}
