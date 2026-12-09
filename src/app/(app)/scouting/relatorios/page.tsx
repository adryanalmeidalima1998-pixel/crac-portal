import { CigShell } from "@/cig/rel/brand";
import ReportsPage from "@/cig/rel/reports/reports-page";
import { cigPage } from "@/cig/rel/page-context";

export default async function RelatoriosJogadores() {
  const { brand } = await cigPage();
  return (
    <CigShell brand={brand}>
      <ReportsPage />
    </CigShell>
  );
}
