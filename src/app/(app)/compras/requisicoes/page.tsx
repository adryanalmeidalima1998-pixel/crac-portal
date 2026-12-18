import { Acervo } from "@/components/acervo";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead, Vazio } from "@/components/ui";
import { data, moeda } from "@/lib/format";
import { PRIORIDADES, STATUS, type StatusRequisicao } from "@/lib/compras/requisicoes";
import { permite } from "@/lib/permissoes";
import { exigirArea } from "@/server/auth";
import { query } from "@/server/db";
import { eAprovador, listarRequisicoes, type Escopo } from "@/server/compras/requisicoes";

export const metadata = { title: "Requisições de compra" };
const COR_PRIORIDADE: Record<string, string> = { urgente: "badge-alerta", alta: "badge-atencao", normal: "badge-info", baixa: "badge-muted" };

/** Requisições: o solicitante vê as dele; o aprovador, as que a alçada cobre; Compras e Almoxarifado, todas. */
export default async function Requisicoes({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const u = await exigirArea("compras");
  if (!permite(u.perfil, "cmp.requisicoes", "solicitar")) notFound();
  const sp = await searchParams;
  const aprovador = await eAprovador(u);
  const todas = permite(u.perfil, "cmp.requisicoes", "ver_todas");
  const abas: { id: Escopo; nome: string }[] = [
    { id: "minhas", nome: "Minhas requisições" },
    ...(aprovador ? [{ id: "aprovar" as const, nome: "Para minha aprovação" }] : []),
    { id: "todas", nome: todas ? "Todas" : "Que decidi" },
  ];
  const padrao: Escopo = aprovador && !todas ? "aprovar" : todas ? "todas" : "minhas";
  const escopo = (abas.find((a) => a.id === sp.escopo)?.id ?? padrao) as Escopo;
  const [lista, areas, contAprovar] = await Promise.all([
    listarRequisicoes(u, { escopo, status: sp.status, prioridade: sp.prioridade, area: sp.area, q: sp.q, de: sp.de, ate: sp.ate }),
    query<{ id: string; nome: string }>("SELECT id, nome FROM centros_custo WHERE ativo ORDER BY nome"),
    aprovador ? listarRequisicoes(u, { escopo: "aprovar" }).then((l) => l.length) : Promise.resolve(0),
  ]);
  const base = "/compras/requisicoes";
  return (
    <>
      <PageHead titulo="Requisições de compra" kicker={escopo === "aprovar" ? "Aguardando a sua decisão (dentro da sua alçada)" : escopo === "minhas" ? "O que você pediu" : "Acompanhamento"}>
        <Link className="btn" href="/compras/requisicoes/nova">Nova requisição</Link>
      </PageHead>
      <div className="toolbar" style={{ marginBottom: 12 }}>
        {abas.map((a) => (
          <Link key={a.id} className="chip" aria-current={escopo === a.id ? "true" : undefined} href={`${base}?escopo=${a.id}`}>
            {a.nome}{a.id === "aprovar" && contAprovar > 0 ? ` (${contAprovar})` : ""}
          </Link>
        ))}
      </div>
      <form className="card toolbar no-print" style={{ marginBottom: 14, padding: 12 }} action={base}>
        <input type="hidden" name="escopo" value={escopo} />
        <input name="q" placeholder="Nº, item ou justificativa" defaultValue={sp.q ?? ""} aria-label="Buscar" style={{ minWidth: 200 }} />
        <select name="status" defaultValue={sp.status ?? ""} aria-label="Status">
          <option value="">Todos os status</option>
          {(Object.keys(STATUS) as StatusRequisicao[]).map((s) => <option key={s} value={s}>{STATUS[s].nome}</option>)}
        </select>
        <details className="filtros-extras" open={!!(sp.prioridade||sp.area||sp.de||sp.ate)}><summary>Mais filtros</summary><div><select name="prioridade" defaultValue={sp.prioridade ?? ""} aria-label="Prioridade">
          <option value="">Todas as prioridades</option>
          {Object.entries(PRIORIDADES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <select name="area" defaultValue={sp.area ?? ""} aria-label="Área">
          <option value="">Todas as áreas</option>
          {areas.map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}
        </select>
        <label style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>Necessidade<input type="date" name="de" defaultValue={sp.de ?? ""} aria-label="Necessidade de" /></label>
        <label style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>a<input type="date" name="ate" defaultValue={sp.ate ?? ""} aria-label="Necessidade até" /></label>
        </div></details><button className="btn btn-dark btn-sm">Filtrar</button>
        <Link className="btn btn-ghost btn-sm" href={`${base}?escopo=${escopo}`}>Limpar</Link>
      </form>
      {lista.length === 0 ? (
        <Vazio titulo={escopo === "aprovar" ? "Nada aguardando a sua aprovação" : "Nenhuma requisição encontrada"}>
          {escopo === "minhas" && <Link className="btn" href="/compras/requisicoes/nova">Fazer uma requisição</Link>}
        </Vazio>
      ) : (
        <div className="card table-wrap">
          <Acervo nome="requisições" buscaExterna><table className="requisicoes-compra">
            <thead><tr><th>Nº</th><th>Solicitante</th><th>Área</th><th>Necessidade</th><th>Prioridade</th><th>Status</th><th>Próxima ação</th><th className="num">A comprar (estim.)</th></tr></thead>
            <tbody>
              {lista.map((r) => (
                <tr key={r.id}>
                  <td style={{ whiteSpace: "nowrap" }}><Link href={`${base}/${r.id}`}><strong>{r.numero}</strong></Link><div className="small muted">{r.itens} {r.itens===1?"item":"itens"}</div></td>
                  <td><Link href={`${base}/${r.id}`}>{r.solicitante}</Link>{r.solicitante_id === u.id && <span className="small muted"> (você)</span>}</td>
                  <td className="small">{r.area}</td>
                  <td>{data(r.data_necessidade)}</td>
                  <td><span className={`badge ${COR_PRIORIDADE[r.prioridade]}`}>{PRIORIDADES[r.prioridade]}</span></td>
                  <td><span className={`badge ${STATUS[r.status].badge}`}>{STATUS[r.status].nome}</span></td>
                  <td className="small">{r.pode_aprovar ? <strong>Sua aprovação</strong> : r.proxima}</td>
                  <td className="num">{moeda(r.valor)}</td>
                </tr>
              ))}
            </tbody>
          </table></Acervo>
        </div>
      )}
    </>
  );
}
