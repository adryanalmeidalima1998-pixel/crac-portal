import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead } from "@/components/ui";
import { data, moeda } from "@/lib/format";
import { hojeBR } from "@/lib/periodo";
import { ETAPAS, ORDEM_ETAPAS } from "@/lib/comercial/crm";
import { permite } from "@/lib/permissoes";
import { exigirArea } from "@/server/auth";
import { painel } from "@/server/comercial/crm";

export const metadata = { title: "Painel comercial" };
const DATA = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Painel: em negociação (CRM, valor estimado), contratado (contratos de patrocínio assinados no período),
 * a receber (parcelas em aberto com vencimento no período) e recebido (baixas no período).
 */
export default async function PainelComercial({ searchParams }: { searchParams: Promise<{ de?: string; ate?: string; temporada?: string }> }) {
  const u = await exigirArea("comercial");
  if (!permite(u.perfil, "com.crm", "ver")) notFound();
  const sp = await searchParams;
  const ano = hojeBR().iso.slice(0, 4);
  const de = sp.de && DATA.test(sp.de) ? sp.de : `${ano}-01-01`;
  const ate = sp.ate && DATA.test(sp.ate) ? sp.ate : `${ano}-12-31`;
  const temporada = sp.temporada && /^\d{4}$/.test(sp.temporada) ? Number(sp.temporada) : null;
  const p = await painel(u, { de, ate, temporada });
  const per = `${data(de)} a ${data(ate)}`;
  const kpi = (titulo: string, valor: number, fonte: string, nota: string) => (
    <div className="card stack" style={{ gap: 4 }}>
      <span className="small muted" style={{ textTransform: "uppercase", letterSpacing: 0.6, fontWeight: 700 }}>{titulo}</span>
      <strong style={{ fontSize: "1.45rem" }}>{moeda(valor)}</strong>
      <span className="small">{nota}</span>
      <span className="small muted">Fonte: {fonte}</span>
    </div>
  );
  return (
    <>
      <PageHead titulo="Painel comercial" kicker={`Patrocínios · ${per}${temporada ? ` · negociação da temporada ${temporada}` : ""}`}>
        {u.perfil!=="juridico"&&<Link className="btn" href="/comercial/propriedades">Propriedades e TV</Link>}
        <Link className="btn btn-ghost" href="/comercial/funil">Funil</Link>
      </PageHead>
      <form className="card toolbar no-print" style={{ marginBottom: 14, padding: 12 }}>
        <label style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>De<input type="date" name="de" defaultValue={de} /></label>
        <label style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>até<input type="date" name="ate" defaultValue={ate} /></label>
        <label style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>Temporada (negociação)<input name="temporada" placeholder="todas" defaultValue={sp.temporada ?? ""} style={{ width: 80 }} /></label>
        <button className="btn btn-dark btn-sm">Aplicar</button>
      </form>
      <div className="painel-kpis" style={{ marginBottom: 14 }}>
        {kpi("Em negociação", p.negociacao.valor, "CRM (valor estimado das oportunidades abertas)", `${p.negociacao.qtd} oportunidade(s)${temporada ? ` da temporada ${temporada}` : ""}`)}
        {kpi("Contratado", p.contratado, "contratos de patrocínio assinados (valor do título, com aditivos)", `${p.contratos.length} contrato(s) assinados no período`)}
        {kpi("A receber", p.aReceberTotal, "parcelas em aberto no financeiro", `${p.aReceber.length} parcela(s) com vencimento no período`)}
        {kpi("Recebido", p.recebidoTotal, "baixas financeiras (sem estornos)", `${p.recebido.length} baixa(s) no período`)}
      </div>
      <div className="grid grid-2" style={{ marginBottom: 14 }}>
        <div className="card table-wrap">
          <div className="card-head"><h2>Funil por etapa</h2><span className="card-note">{temporada ? `temporada ${temporada}` : "todas as temporadas"}</span></div>
          <table><tbody>
            {ORDEM_ETAPAS.map((e) => { const x = p.porEtapa.find((y) => y.etapa === e); return (
              <tr key={e}><td><Link href={`/comercial/funil${temporada ? `?temporada=${temporada}` : "?temporada=todas"}`}><span className={`badge ${ETAPAS[e].badge}`}>{ETAPAS[e].nome}</span></Link></td><td className="num">{x?.n ?? 0}</td><td className="num">{moeda(x?.v ?? 0)}</td></tr>
            ); })}
          </tbody></table>
        </div>
        <div className="card table-wrap">
          <div className="card-head"><h2>Contratado no período</h2><span className="card-note">por data de assinatura</span></div>
          {p.contratos.length === 0 ? <p className="small muted">Nenhum contrato assinado no período.</p> : (
            <table><tbody>{p.contratos.map((k) => <tr key={k.id}><td><Link href={`/juridico/contratos/${k.id}`}>{k.numero}</Link><div className="small muted">{k.parceiro}</div></td><td className="small">{data(k.data_assinatura)}</td><td className="small muted">{k.fonte}</td><td className="num">{moeda(k.valor)}</td></tr>)}</tbody></table>
          )}
        </div>
      </div>
      <div className="grid grid-2">
        <div className="card table-wrap">
          <div className="card-head"><h2>A receber</h2><span className="card-note">parcelas em aberto, por vencimento</span></div>
          {p.aReceber.length === 0 ? <p className="small muted">Nada a receber no período.</p> : (
            <table><tbody>{p.aReceber.map((x, i) => <tr key={i}><td>{x.contrato}<div className="small muted">{x.titulo} · parcela {x.numero}</div></td><td className="small">{data(x.vencimento)}</td><td className={`num ${x.vencimento < hojeBR().iso ? "neg" : ""}`}>{moeda(x.saldo)}</td></tr>)}</tbody></table>
          )}
        </div>
        <div className="card table-wrap">
          <div className="card-head"><h2>Recebido</h2><span className="card-note">baixas no período</span></div>
          {p.recebido.length === 0 ? <p className="small muted">Nada recebido no período.</p> : (
            <table><tbody>{p.recebido.map((x, i) => <tr key={i}><td>{x.contrato}<div className="small muted">{x.titulo}</div></td><td className="small">{data(x.data_baixa)}</td><td className="num">{moeda(x.valor)}</td></tr>)}</tbody></table>
          )}
        </div>
      </div>
    </>
  );
}
