import { Acervo } from "@/components/acervo";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm, SubmitButton } from "@/scouting/ds/form";
import { createCompetition } from "@/scouting/import-actions";
import { ImportScoutingForm } from "@/scouting/pages/import-form";
import { canImportScouting, listDatasets, listScoutLeagues, scoutContext } from "@/scouting/queries";
import { Empty, PageHead } from "@/scouting/ui";

export default async function ImportacoesPage({ searchParams }: {
  searchParams: Promise<{ tipo?: string; liga?: string }>;
}) {
  const ctx = await scoutContext();
  if (!canImportScouting(ctx.role)) notFound();
  const { tipo, liga } = await searchParams;
  const youth = tipo === "jovens";
  const [catalog, datasets] = await Promise.all([listScoutLeagues(ctx.tenant.id), listDatasets(ctx.tenant.id)]);
  const privateLeagues = catalog.filter((l) => l.tenantId === ctx.tenant.id);
  const leagues = catalog.filter((l) => l.tenantId || !privateLeagues.some((p) => p.name === l.name && p.country === l.country && p.kind === l.kind));
  const preselected = catalog.find((l) => l.id === liga);
  const selection = leagues.find((l) => l.id === liga || (preselected &&
    l.name === preselected.name && l.country === preselected.country && l.kind === preselected.kind));
  const loaded = datasets.filter((d) => d.tenantId === ctx.tenant.id && (!youth || d.kind === "base"));
  return (
    <>
      <PageHead eyebrow="Gestão da base" title="Importar planilhas" sub={`As planilhas enviadas aqui ficam no ambiente da ${ctx.tenant.displayName}.`} />
      <nav className="tabs" aria-label="Tipo de importação" style={{ marginBottom: 14 }}>
        <Link href="/scouting/importacoes" aria-current={youth ? undefined : "page"}>Ligas e copas</Link>
        <Link href="/scouting/importacoes?tipo=jovens" aria-current={youth ? "page" : undefined}>Jovens Sub-20</Link>
      </nav>
      <div className="grid grid-2" style={{ alignItems: "start" }}>
        <section className="card stack">
          <h2>{youth ? "Importar planilha de jovens" : "Importar competição"}</h2>
          <p className="small muted">{youth
            ? "Use uma aba por competição e coloque o nome da competição no título da aba."
            : "Escolha a competição e a temporada. Use um arquivo .xlsx com uma aba de atletas por envio."}</p>
          <ImportScoutingForm key={youth ? "youth" : "league"} youth={youth} leagues={leagues} leagueId={selection?.id ?? ""} year={new Date().getFullYear()} />
        </section>
        {!youth && (
          <section className="card">
            <h2>Cadastrar competição</h2>
            <ActionForm action={createCompetition}>
              <div className="form-row">
                <label>Nome<input name="name" required maxLength={80} /></label>
                <label>País<input name="country" required maxLength={60} /></label>
              </div>
              <div className="form-row">
                <label>Região<input name="region" required defaultValue="América do Sul" maxLength={60} /></label>
                <label>Tipo<select name="kind"><option value="liga">Liga</option><option value="copa">Copa</option><option value="base">Base</option></select></label>
              </div>
              <div><SubmitButton>Cadastrar</SubmitButton></div>
            </ActionForm>
          </section>
        )}
      </div>
      <section style={{ marginTop: 22 }}>
        <h2>Planilhas importadas</h2>
        {!loaded.length ? <Empty title="Nenhuma planilha importada por este cliente" /> : (
          <div className="card table-wrap">
            <Acervo><table>
              <thead><tr><th>Competição</th><th>Temporada</th><th className="num">Registros</th><th>Atualizada em</th></tr></thead>
              <tbody>{loaded.map((d) => (
                <tr key={d.id}>
                  <td><Link href={`/scouting/ligas/${d.slug}?temporada=${encodeURIComponent(d.season)}`}>{d.name}</Link></td>
                  <td>{d.season}</td><td className="num">{d.rowCount}</td><td>{d.updatedAt.toLocaleDateString("pt-BR")}</td>
                </tr>
              ))}</tbody>
            </table></Acervo>
          </div>
        )}
      </section>
    </>
  );
}
