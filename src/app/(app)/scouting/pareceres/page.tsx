import { Acervo } from "@/components/acervo";
import Link from "next/link";
import { latestByKeys, listReports, scoutContext } from "@/scouting/queries";
import { deleteReport } from "@/scouting/actions";
import { CONF_LABEL, DECISION_LABEL, Empty, PageHead } from "@/scouting/ui";

export default async function PareceresPage() {
  const ctx = await scoutContext();
  const reports = await listReports(ctx.tenant.id);
  const latest = await latestByKeys(ctx.tenant.id, [...new Set(reports.map((r) => r.playerKey))]);
  const canWrite = ctx.role !== "viewer";
  return (
    <>
      <PageHead eyebrow="Minha área" title="Pareceres" sub="Avaliação do analista: nível atual, projeção, teto e decisão. Cada parecer vira PDF para enviar ao clube." />
      {!reports.length ? <Empty title="Nenhum parecer ainda">Na ficha do atleta, role até “Novo parecer”.</Empty> : (
        <div className="card table-wrap">
          <Acervo><table>
            <thead><tr><th>Atleta</th><th>Decisão</th><th>Nível atual</th><th>Projeção</th><th>Confiança</th><th>Data</th><th /></tr></thead>
            <tbody>
              {reports.map((r) => {
                const l = latest.get(r.playerKey);
                return (
                  <tr key={r.id}>
                    <td><Link href={`/scouting/pareceres/${r.id}`}><b>{r.playerName}</b></Link><div className="small muted">{l ? `${l.team} · ${l.league}` : "fora da base atual"}</div></td>
                    <td><span className={`sc-dec sc-dec-${r.decision}`}>{DECISION_LABEL[r.decision]}</span></td>
                    <td className="small">{r.levelNow ?? "-"}</td>
                    <td className="small">{r.projection ?? "-"}</td>
                    <td className="small">{CONF_LABEL[r.confidence]}</td>
                    <td className="small">{r.createdAt.toLocaleDateString("pt-BR")}</td>
                    <td>{canWrite && <form action={deleteReport}><input type="hidden" name="reportId" value={r.id} /><button className="btn btn-ghost" type="submit">Excluir</button></form>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table></Acervo>
        </div>
      )}
    </>
  );
}
