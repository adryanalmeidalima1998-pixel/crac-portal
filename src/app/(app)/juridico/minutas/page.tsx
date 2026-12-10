import Link from "next/link";
import { PageHead, Vazio } from "@/components/ui";
import { ContratosTabela } from "@/components/contratos-tabela";
import { exigirArea } from "@/server/auth";
import { listarContratos, opcoesContrato } from "@/server/juridico/contratos";

export const metadata = { title: "Minutas" };

/** Minutas em andamento: rascunho, revisão jurídica, aprovação e assinatura. */
export default async function Minutas({ searchParams }: { searchParams: Promise<{ status?: string; q?: string }> }) {
  const u = await exigirArea("juridico");
  const sp = await searchParams;
  const [lista, op] = await Promise.all([listarContratos(u, { minutas: true, status: sp.status, q: sp.q }), opcoesContrato(u)]);
  const etapas: [string, string][] = [["", "Todas"], ["rascunho", "Rascunho"], ["em_revisao", "Em revisão jurídica"], ["revisado", "Aguardando aprovação"], ["aprovado", "Aguardando assinatura"]];
  return (
    <>
      <PageHead titulo="Minutas" kicker="Do rascunho à assinatura">
        {op.tipos.length > 0 && <Link className="btn" href="/juridico/minutas/nova">Gerar minuta</Link>}
      </PageHead>
      <div className="toolbar" style={{ marginBottom: 12 }}>
        {etapas.map(([k, v]) => <Link key={k} className="chip" aria-current={(sp.status ?? "") === k ? "true" : undefined} href={k ? `/juridico/minutas?status=${k}` : "/juridico/minutas"}>{v}</Link>)}
      </div>
      {lista.length === 0 ? <Vazio titulo="Nenhuma minuta em andamento">{op.tipos.length > 0 && <Link className="btn" href="/juridico/minutas/nova">Gerar minuta</Link>}</Vazio> : <ContratosTabela lista={lista} />}
    </>
  );
}
