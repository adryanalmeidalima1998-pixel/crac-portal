import Link from "next/link";
import { notFound } from "next/navigation";
import { getReport, latestByKeys, scoutContext } from "@/scouting/queries";
import { PrintButton } from "@/scouting/client";
import { CONF_LABEL, DECISION_LABEL, contract } from "@/scouting/ui";

function Block({ title, text }: { title: string; text: string | null }) {
  if (!text) return null;
  return <section className="sc-report-block"><h3>{title}</h3>{text.split("\n").filter(Boolean).map((l, i) => <p key={i}>{l}</p>)}</section>;
}

export default async function ParecerPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await scoutContext();
  const { id } = await params;
  const r = await getReport(ctx.tenant.id, id);
  if (!r) notFound();
  const l = (await latestByKeys(ctx.tenant.id, [r.playerKey])).get(r.playerKey);
  return (
    <article className="sc-report">
      <div className="toolbar no-print" style={{ justifyContent: "space-between", marginBottom: 16 }}>
        <Link className="btn btn-ghost" href="/scouting/pareceres">Voltar</Link>
        <div className="toolbar">{l && <Link className="btn btn-ghost" href={`/scouting/atleta/${l.id}`}>Ficha do atleta</Link>}<PrintButton /></div>
      </div>
      <header className="sc-report-head">
        <div>
          <div className="sc-eyebrow">Parecer de scouting · {ctx.tenant.displayName}</div>
          <h1>{r.playerName}</h1>
          <p>{l ? `${l.team} · ${l.positions} · ${l.age ?? "-"} anos · contrato até ${contract(l.contractEnd)} · ${l.league} ${l.season}` : "Atleta fora da base atual"}</p>
        </div>
        <div className={`sc-report-dec sc-dec-${r.decision}`}>{DECISION_LABEL[r.decision]}</div>
      </header>
      <section className="sc-report-levels">
        <div><span>Nível atual</span><b>{r.levelNow ?? "-"}</b></div>
        <div><span>Projeção</span><b>{r.projection ?? "-"}</b></div>
        <div><span>Teto</span><b>{r.ceiling ?? "-"}</b></div>
        <div><span>Confiança</span><b>{CONF_LABEL[r.confidence]}</b></div>
      </section>
      <Block title="Perfil" text={r.profile} />
      <div className="sc-two">
        <Block title="Qualidades" text={r.qualities} />
        <Block title="Pontos de atenção" text={r.attention} />
      </div>
      <Block title="Encaixe e mercado" text={r.fit} />
      <Block title="O que exige vídeo" text={r.videoCheck} />
      <footer className="sc-print-foot">Parecer de {r.createdAt.toLocaleDateString("pt-BR")}. Portal do CRAC. Dados estatísticos: Wyscout.</footer>
    </article>
  );
}
