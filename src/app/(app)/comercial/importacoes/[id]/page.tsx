import { Acervo } from "@/components/acervo";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead } from "@/components/ui";
import { CAMPOS_CRM, ETAPAS, ROTULO_ALTERACAO, type CampoCrm, type Etapa } from "@/lib/comercial/crm";
import { permite } from "@/lib/permissoes";
import { exigirArea } from "@/server/auth";
import { obterImportacao } from "@/server/comercial/crm";
import { query } from "@/server/db";

export const metadata = { title: "Lote importado" };
const ACAO: Record<string, { nome: string; badge: string }> = {
  criar: { nome: "Criada", badge: "badge-ok" }, atualizar: { nome: "Atualizada", badge: "badge-info" }, sem_alteracao: { nome: "Sem alteração", badge: "badge-muted" },
  repetida: { nome: "Repetida (consolidada)", badge: "badge-muted" }, rejeitar: { nome: "Rejeitada", badge: "badge-alerta" },
};
const fmt = (k: string, v: unknown) => (v === null || v === undefined || v === "" ? "vazio" : k === "valor" ? Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
  : k === "etapa" ? ETAPAS[v as Etapa]?.nome ?? String(v) : k === "data_retorno" ? String(v).split("-").reverse().join("/") : String(v));

export default async function Lote({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string }> }) {
  const u = await exigirArea("comercial");
  const l = await obterImportacao(u, (await params).id);
  if (!l) notFound();
  const sp = await searchParams;
  const nums = [...new Set(l.resultado.map((r) => r.oportunidade).filter(Boolean))] as string[];
  const ids = new Map((await query<{ id: string; numero: string }>("SELECT id, numero FROM com_oportunidades WHERE numero = ANY($1::text[])", [nums])).map((x) => [x.numero, x.id]));
  return (
    <>
      <PageHead titulo={l.numero} kicker={`${l.arquivo} · temporada ${l.temporada} · ${l.usuario ?? "-"} em ${l.quando}`}>
        {permite(u.perfil, "com.crm", "importar") && <a className="btn btn-ghost" href={`/api/comercial/importacoes/${l.id}`}>Arquivo original</a>}
        <Link className="btn btn-ghost" href="/comercial/funil">Ver no funil</Link>
      </PageHead>
      {sp.ok && <p className="alert alert-success" role="status" style={{ marginBottom: 14 }}>Importação concluída: {l.criadas} criada(s), {l.atualizadas} atualizada(s), {l.sem_alteracao} sem alteração ou repetida(s) consolidada(s), {l.rejeitadas} rejeitada(s).</p>}
      <div className="card stack" style={{ marginBottom: 14 }}>
        <h2>Abas e mapeamento</h2>
        {l.abas.map((a) => (
          <div key={a.nome} className="small"><strong>{a.nome}</strong> · cabeçalho na linha {a.linha_cabecalho + 1}: {Object.entries(a.mapa).map(([k, col]) => `${CAMPOS_CRM[k as CampoCrm]?.rotulo ?? k} ← "${a.cabecalho?.[col] ?? col}"`).join(" · ")}</div>
        ))}
      </div>
      <div className="card table-wrap">
        <Acervo><table>
          <thead><tr><th>Aba · linha</th><th>Resultado</th><th>Oportunidade</th><th>Detalhe</th><th>Linha original</th></tr></thead>
          <tbody>
            {l.resultado.map((r) => (
              <tr key={`${r.aba}-${r.linha}`}>
                <td className="small" style={{ whiteSpace: "nowrap" }}>{r.aba} · {r.linha}</td>
                <td><span className={`badge ${ACAO[r.acao]?.badge}`}>{ACAO[r.acao]?.nome ?? r.acao}</span></td>
                <td>{r.oportunidade ? (ids.get(r.oportunidade) ? <Link href={`/comercial/oportunidades/${ids.get(r.oportunidade)}`}>{r.oportunidade}</Link> : r.oportunidade) : "-"}</td>
                <td className="small">
                  {r.motivos?.length ? <span className="neg">{r.motivos.join(" ")}</span> : null}
                  {r.repetida_de && r.acao === "repetida" ? `Consolidada com ${r.repetida_de}` : null}
                  {r.alteracoes && Object.keys(r.alteracoes).length > 0 && Object.entries(r.alteracoes).map(([k, [a, b]]) => `${ROTULO_ALTERACAO[k as keyof typeof ROTULO_ALTERACAO] ?? k}: ${fmt(k, a)} → ${fmt(k, b)}`).join("; ")}
                  {r.contrapartidas?.length ? <div>+ {r.contrapartidas.join(", ")}</div> : null}
                </td>
                <td className="small muted ellipsis" style={{ maxWidth: 360 }}>{r.original.filter(Boolean).join(" | ")}</td>
              </tr>
            ))}
          </tbody>
        </table></Acervo>
      </div>
    </>
  );
}
