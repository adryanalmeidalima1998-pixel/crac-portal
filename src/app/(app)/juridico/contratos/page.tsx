import Link from "next/link";
import { PageHead, Vazio } from "@/components/ui";
import { ContratosTabela } from "@/components/contratos-tabela";
import { ProcessarAtivacoes } from "@/components/contrato-acoes";
import { STATUS_CONTRATO, type StatusContrato } from "@/lib/juridico/contratos";
import { permite } from "@/lib/permissoes";
import { exigirArea } from "@/server/auth";
import { listarContratos, listarTipos, opcoesContrato } from "@/server/juridico/contratos";

export const metadata = { title: "Contratos" };

/** Contratos, aditivos e distratos com vigência, situação financeira e próximos vencimentos. */
export default async function Contratos({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const u = await exigirArea("juridico");
  const sp = await searchParams;
  const [lista, tipos, op] = await Promise.all([
    listarContratos(u, { tipo: sp.tipo, status: sp.status, especie: sp.especie, q: sp.q, vencendo: sp.vencendo === "1", vencDe:sp.vencDe,vencAte:sp.vencAte }), listarTipos(), opcoesContrato(u),
  ]);
  const tipo = tipos.find((t) => t.codigo === sp.tipo);
  return (
    <>
      <PageHead titulo={sp.vencendo === "1" ? "Contratos vencendo em 60 dias" : tipo ? `Contratos de ${tipo.nome.toLowerCase()}` : "Contratos"} kicker="Vigência, financeiro, aditivos e distratos">
        {op.tipos.some((t) => !tipo || t.id === tipo.id) && <Link className="btn" href={`/juridico/minutas/nova${tipo ? `?tipo=${tipo.codigo}` : ""}`}>Gerar minuta</Link>}
      </PageHead>
      {permite(u.perfil, "jur.contratos", "ativar") && <div style={{ marginBottom: 12 }}><ProcessarAtivacoes /></div>}
      <form className="card toolbar no-print" style={{ marginBottom: 14, padding: 12 }}>
        <input name="q" placeholder="Nº, objeto ou parte" defaultValue={sp.q ?? ""} aria-label="Buscar" style={{ minWidth: 200 }} />
        <select name="tipo" defaultValue={sp.tipo ?? ""} aria-label="Tipo"><option value="">Todos os tipos</option>{tipos.map((t) => <option key={t.id} value={t.codigo}>{t.nome}</option>)}</select>
        <select name="status" defaultValue={sp.status ?? ""} aria-label="Situação"><option value="">Toda situação</option>
          {(Object.keys(STATUS_CONTRATO) as StatusContrato[]).map((s) => <option key={s} value={s}>{STATUS_CONTRATO[s].nome}</option>)}</select>
        <select name="especie" defaultValue={sp.especie ?? ""} aria-label="Espécie"><option value="">Contratos, aditivos e distratos</option><option value="contrato">Só contratos</option><option value="aditivo">Só aditivos</option><option value="distrato">Só distratos</option></select>
        <label style={{ flexDirection: "row", alignItems: "center", gap: 6 }}><input type="checkbox" name="vencendo" value="1" defaultChecked={sp.vencendo === "1"} /> Vencendo em 60 dias</label>
        <label>Vigência final de<input type="date" name="vencDe" defaultValue={sp.vencDe??""}/></label><label>Até<input type="date" name="vencAte" defaultValue={sp.vencAte??""}/></label><button className="btn btn-dark btn-sm">Filtrar</button>
        <Link className="btn btn-ghost btn-sm" href="/juridico/contratos">Limpar</Link>
      </form>
      {lista.length === 0 ? <Vazio titulo="Nenhum contrato encontrado" /> : <ContratosTabela lista={lista} />}
    </>
  );
}
