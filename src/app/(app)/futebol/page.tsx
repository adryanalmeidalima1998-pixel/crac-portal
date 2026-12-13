import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead, Vazio } from "@/components/ui";
import { permite } from "@/lib/permissoes";
import { hojeBR } from "@/lib/periodo";
import { DIAS, addDias, ddmm, focoDe, segundaDe } from "@/lib/futebol/microciclo";
import { exigirArea } from "@/server/auth";
import { minhasEquipes } from "@/server/futebol/elenco";
import { agenda } from "@/server/futebol/programacao";

export const metadata = { title: "Agenda e microciclo" };

/** Agenda semanal do profissional do CRAC. */
export default async function Agenda({ searchParams }: { searchParams: Promise<{ inicio?: string; ok?: string }> }) {
  const u = await exigirArea("elenco");
  if (!permite(u.perfil, "fut.futebol", "ver")) notFound();
  const sp = await searchParams;
  const h = hojeBR().iso;
  const inicio = segundaDe(sp.inicio && /^\d{4}-\d{2}-\d{2}$/.test(sp.inicio) ? sp.inicio : h);
  const fim = addDias(inicio, 6);
  const equipe = (await minhasEquipes(u)).find((e) => e.codigo === "PRO" && e.tipo === "profissional");
  const prog = permite(u.perfil, "fut.futebol", "programar");
  if (!equipe) return (<><PageHead titulo="Agenda e microciclo" /><Vazio titulo="Agenda do profissional indisponível para seu perfil"><p className="small">Os vínculos de acesso ficam em Futebol &gt; Equipes e comissão.</p></Vazio></>);
  const { sessoes: ses, jogos, md: rotulos } = await agenda(u, { equipe: equipe.id, de: inicio, ate: fim });
  const md = rotulos[equipe.id] ?? {};
  const q = (data: string) => `/futebol?${new URLSearchParams({ inicio: data })}`;
  const minutos = ses.filter((s) => s.status !== "cancelada").reduce((a, s) => a + s.minutos, 0);
  return (
    <>
      <PageHead titulo="Agenda e microciclo" kicker={`${equipe.nome} · semana de ${ddmm(inicio)} a ${ddmm(fim)} · ${ses.filter((s) => s.status !== "cancelada").length} sessão(ões), ${minutos} min, ${jogos.length} jogo(s)`}>
        <Link className="btn" href={`/futebol/programacao?inicio=${inicio}`}>Programação semanal</Link>
        <Link className="btn btn-ghost" href={q(addDias(inicio, -7))}>Semana anterior</Link>
        <Link className="btn btn-ghost" href={q(segundaDe(h))}>Hoje</Link>
        <Link className="btn btn-ghost" href={q(addDias(inicio, 7))}>Próxima</Link>
      </PageHead>
      {sp.ok === "excluida" && <p className="alert alert-success" style={{ marginBottom: 14 }}>Sessão excluída.</p>}
      <div className="semana">
        {DIAS.map((nome, i) => {
          const d = addDias(inicio, i);
          const sd = ses.filter((s) => s.data === d);
          const jd = jogos.filter((j) => j.data === d);
          return (
            <section key={d} className={`semana-dia ${d === h ? "hoje" : ""} ${!sd.length && !jd.length ? "semana-dia-vazio" : ""}`} aria-label={`${nome} ${ddmm(d)}`}>
              <header><span>{nome.slice(0, 3)} {ddmm(d)}</span>{md[d] && <span className="md">{md[d]}</span>}</header>
              {jd.map((j) => (
                <Link key={j.id} href={`/futebol/jogos/${j.id}`} className="evento jogo">
                  <strong>{j.horario ?? ""} {j.mando === "fora" ? "@ " : "x "}{j.adversario}</strong>
                  <small>{[j.competicao, j.local].filter(Boolean).join(" · ") || "Jogo"}{j.gols_pro != null ? ` · ${j.gols_pro} x ${j.gols_contra}` : ""}</small>
                </Link>
              ))}
              {sd.map((s) => {
                const f = focoDe(s.tipo, s.valencia);
                return (
                  <Link key={s.id} href={`/futebol/sessoes/${s.id}`} className={`evento ${s.status === "cancelada" ? "cancelada" : ""}`} style={{ borderLeftColor: f?.cor ?? (s.tipo === "goleiros" ? "#1d4ed8" : "#0a7bb8"), background: f?.fundo }}>
                    <strong>{s.horario ?? "Horário a definir"} · {s.tipo === "goleiros" ? "Goleiros" : "Campo"}</strong>
                    {f && <small style={{ color: "inherit", fontWeight: 700 }}>{f.label}</small>}
                    {s.objetivo && <small>{s.objetivo}</small>}
                    <small>{s.blocos.length} exercício(s), {s.minutos} min{s.status !== "planejada" ? ` · ${s.status}` : ""}</small>
                  </Link>
                );
              })}
              {prog && <div className="toolbar semana-dia-acoes" style={{ marginTop: "auto" }}>
                <Link className="small" href={`/futebol/sessoes/nova?equipe=${equipe.id}&data=${d}`}>+ sessão</Link>
                <Link className="small" href={`/futebol/jogos/novo?equipe=${equipe.id}&data=${d}`}>+ jogo</Link>
              </div>}
            </section>
          );
        })}
      </div>
    </>
  );
}
