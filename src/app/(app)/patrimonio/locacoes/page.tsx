import { Acervo } from "@/components/acervo";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead, Vazio } from "@/components/ui";
import { data, moeda } from "@/lib/format";
import { permite } from "@/lib/permissoes";
import { STATUS_CONTRATO } from "@/lib/juridico/contratos";
import { PAPEIS } from "@/lib/patrimonio/regras";
import { exigirArea } from "@/server/auth";
import { listarLocacoes } from "@/server/patrimonio/imoveis";

export const metadata = { title: "Locações" };

/** Locações do clube como locador (a receber) e locatário (a pagar), com o contrato e o título financeiro de cada uma. */
export default async function Locacoes({ searchParams }: { searchParams: Promise<{ papel?: string; todas?: string }> }) {
  const u = await exigirArea("patrimonio");
  if (!permite(u.perfil, "pat.patrimonio", "ver")) notFound();
  const sp = await searchParams;
  const l = await listarLocacoes(u, { papel: sp.papel, ativas: sp.todas !== "1" });
  const tot = (p: "locador" | "locatario") => l.filter((x) => x.papel === p).reduce((a, x) => a + x.em_aberto, 0);
  const chip = (href: string, rot: string, at: boolean) => <Link className="chip" aria-current={at ? "true" : undefined} href={href}>{rot}</Link>;
  return (
    <>
      <PageHead titulo="Locações" kicker={`A receber em aberto ${moeda(tot("locador"))} · a pagar em aberto ${moeda(tot("locatario"))}`}>
        <Link className="btn btn-ghost" href="/juridico/contratos?tipo=locacao">Contratos no Jurídico</Link>
      </PageHead>
      <div className="toolbar no-print" style={{ marginBottom: 14 }}>
        {chip("/patrimonio/locacoes", "Todas", !sp.papel)}
        {chip("/patrimonio/locacoes?papel=locador", "Clube locador (a receber)", sp.papel === "locador")}
        {chip("/patrimonio/locacoes?papel=locatario", "Clube locatário (a pagar)", sp.papel === "locatario")}
        {chip(`/patrimonio/locacoes?todas=1${sp.papel ? `&papel=${sp.papel}` : ""}`, "Incluir encerradas e canceladas", sp.todas === "1")}
      </div>
      {l.length === 0 ? <Vazio titulo="Nenhuma locação"><p className="small">Abra um imóvel e use Minuta de locação, ou vincule um contrato de locação já existente.</p></Vazio> : (
        <div className="card table-wrap">
          <Acervo><table>
            <thead><tr><th>Imóvel</th><th>Clube</th><th>Contrato</th><th>Outra parte</th><th>Vigência</th><th>Situação</th><th>Título</th><th className="num">Valor</th><th className="num">Liquidado</th><th className="num">Em aberto</th></tr></thead>
            <tbody>{l.map((x) => (
              <tr key={x.id}>
                <td><Link href={`/patrimonio/imoveis/${x.imovel_id}`}>{x.imovel}</Link><div className="small muted">{x.imovel_codigo}</div></td>
                <td>{PAPEIS[x.papel].nome}<div className="small muted">{PAPEIS[x.papel].direcao}</div></td>
                <td>{x.contrato}</td><td>{x.parte ?? "-"}</td>
                <td>{data(x.vigencia_inicio)} a {x.vigencia_fim ? data(x.vigencia_fim) : "indeterminado"}</td>
                <td><span className={`badge ${STATUS_CONTRATO[x.situacao].badge}`}>{STATUS_CONTRATO[x.situacao].nome}</span>{x.alerta === "vence_em_breve" && <div className="small neg">termina em {x.dias} dia(s)</div>}</td>
                <td>{x.titulo ?? <span className="small muted">sem título</span>}{x.titulo_tipo && <div className="small muted">{x.titulo_tipo === "pagar" ? "a pagar" : "a receber"}</div>}</td>
                <td className="num">{moeda(x.valor_total)}</td><td className="num">{moeda(x.liquidado)}</td><td className="num">{moeda(x.em_aberto)}</td>
              </tr>
            ))}</tbody>
          </table></Acervo>
        </div>
      )}
    </>
  );
}
