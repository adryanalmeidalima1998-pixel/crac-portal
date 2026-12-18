import { Acervo } from "@/components/acervo";
import Link from "next/link";
import { latestByKeys, listReports, listWatch, scoutContext } from "@/scouting/queries";
import { removeWatch } from "@/scouting/actions";
import { DECISION_LABEL, Empty, LIST_LABEL, PageHead, ScoreBadge, contract, groupShort } from "@/scouting/ui";

const ORDER = ["carteira", "alvo", "monitorar"] as const;
const HELP = { carteira: "Atletas representados pela agência.", alvo: "Quem vocês querem trazer ou oferecer.", monitorar: "Acompanhar a evolução a cada atualização da base." };

export default async function CarteiraPage() {
  const ctx = await scoutContext();
  const t = ctx.tenant.id;
  const [watch, reports] = await Promise.all([listWatch(t), listReports(t)]);
  const latest = await latestByKeys(t, watch.map((w) => w.playerKey));
  const lastReport = new Map<string, (typeof reports)[number]>();
  for (const r of reports) if (!lastReport.has(r.playerKey)) lastReport.set(r.playerKey, r);
  const canWrite = ctx.role !== "viewer";

  return (
    <>
      <PageHead eyebrow="Minha área" title="Carteira e alvos" sub="Sua lista fica separada da base: só a sua equipe vê. Os números se atualizam a cada nova planilha." />
      {!watch.length ? <Empty title="Lista vazia">Abra a ficha de um atleta e use “Adicionar à lista”.</Empty> : ORDER.map((list) => {
        const items = watch.filter((w) => w.list === list);
        if (!items.length) return null;
        return (
          <section key={list} className="card table-wrap" style={{ marginBottom: 16 }}>
            <div className="sc-card-head"><h2>{LIST_LABEL[list]} <span className="muted">({items.length})</span></h2><span className="small muted">{HELP[list]}</span></div>
            <Acervo><table>
              <thead><tr><th>Atleta</th><th>Pos</th><th>Dado mais recente</th><th className="num">Idade</th><th className="num">Contrato</th><th className="num">Nota</th><th>Último parecer</th><th>Observação</th><th /></tr></thead>
              <tbody>
                {items.map((w) => {
                  const l = latest.get(w.playerKey);
                  const r = lastReport.get(w.playerKey);
                  return (
                    <tr key={w.id}>
                      <td>{l ? <Link href={`/scouting/atleta/${l.id}`}><b>{w.name}</b></Link> : <b>{w.name}</b>}<div className="small muted">{l?.team ?? w.team ?? "-"}</div></td>
                      <td><span className="chip">{groupShort(w.posGroup)}</span></td>
                      <td className="small">{l ? `${l.league} ${l.season} · ${l.minutes}'` : <span className="muted">fora da base atual</span>}</td>
                      <td className="num">{l?.age ?? "-"}</td>
                      <td className="num">{contract(l?.contractEnd)}</td>
                      <td className="num"><ScoreBadge value={l?.score} /></td>
                      <td>{r ? <Link href={`/scouting/pareceres/${r.id}`} className={`sc-dec sc-dec-${r.decision}`}>{DECISION_LABEL[r.decision]}</Link> : <span className="muted small">-</span>}</td>
                      <td className="small">{w.notes ?? ""}</td>
                      <td>{canWrite && <form action={removeWatch}><input type="hidden" name="watchId" value={w.id} /><button className="btn btn-ghost" type="submit">Tirar</button></form>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table></Acervo>
          </section>
        );
      })}
    </>
  );
}
