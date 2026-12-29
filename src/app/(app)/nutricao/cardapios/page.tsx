import { GuiaSetor } from "@/components/guia-setor";
import { Acervo } from "@/components/acervo";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead, Vazio } from "@/components/ui";
import { data } from "@/lib/format";
import { hojeBR } from "@/lib/periodo";
import { permite } from "@/lib/permissoes";
import { PUBLICOS, REFEICOES, STATUS_CARDAPIO, ORDEM_REFEICOES } from "@/lib/nutricao/regras";
import { exigirArea } from "@/server/auth";
import { listarCardapios } from "@/server/nutricao/cardapios";

export const metadata = { title: "Cardápios" };
const DIA = /^\d{4}-\d{2}-\d{2}$/;
const somar = (iso: string, n: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

export default async function Cardapios({ searchParams }: { searchParams: Promise<{ de?: string; ate?: string; status?: string }> }) {
  const u = await exigirArea("nutricao");
  if (!permite(u.perfil, "nut.nutricao", "ver")) notFound();
  const sp = await searchParams;
  const h = hojeBR().iso;
  const de = sp.de && DIA.test(sp.de) ? sp.de : somar(h, -7);
  const ate = sp.ate && DIA.test(sp.ate) ? sp.ate : somar(h, 14);
  const monta = permite(u.perfil, "nut.nutricao", "cardapio");
  const l = await listarCardapios(u, { de, ate, status: sp.status });
  return (
    <>
      <PageHead titulo="Cardápios" kicker={monta ? "Planejamento por data, público e porções" : "Cardápios publicados pela nutrição"}>
        {monta && <Link className="btn" href="/nutricao/cardapios/nova">Novo cardápio</Link>}
        <Link className="btn btn-ghost" href="/nutricao/cozinha">Operação do dia</Link>
      {(permite(u.perfil,"nut.nutricao","producao") || permite(u.perfil,"nut.nutricao","individual")) && <Link className="btn btn-ghost" href="/nutricao/semana">Refeições do elenco</Link>}
        {permite(u.perfil,"nut.nutricao","producao") && <Link className="btn btn-primary" href="/nutricao/previsao">Calcular insumos</Link>}
      </PageHead>
      {u.perfil==="nutricao"&&<GuiaSetor perfil={u.perfil}/>}
      <form className="card toolbar no-print" style={{ marginBottom: 14, padding: 12 }}>
        <label style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>De<input type="date" name="de" defaultValue={de} /></label>
        <label style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>até<input type="date" name="ate" defaultValue={ate} /></label>
        {monta && <select name="status" defaultValue={sp.status ?? ""} aria-label="Situação"><option value="">Rascunhos e publicados</option>{Object.entries(STATUS_CARDAPIO).map(([k, v]) => <option key={k} value={k}>{v.nome}</option>)}</select>}
        <button className="btn btn-dark btn-sm">Filtrar</button>
      </form>
      {l.length === 0 ? <Vazio titulo="Nenhum cardápio por data neste período. Consulte a semana em Refeições do elenco." /> : (
        <div className="card table-wrap"><Acervo><table>
          <thead><tr><th>Data</th><th>Público</th><th>Refeições (porções)</th><th>Situação</th><th /></tr></thead>
          <tbody>{l.map((k) => (
            <tr key={k.id}>
              <td><Link href={`/nutricao/cardapios/${k.id}`}>{data(k.data)}</Link>{k.data === h && <span className="badge badge-info" style={{ marginLeft: 6 }}>hoje</span>}</td>
              <td>{PUBLICOS[k.publico]}</td>
              <td className="small">{[...k.refeicoes].sort((a, b) => ORDEM_REFEICOES.indexOf(a.tipo) - ORDEM_REFEICOES.indexOf(b.tipo)).map((r) => `${REFEICOES[r.tipo]} (${r.porcoes})${r.confirmada ? " ✓" : ""}`).join(" · ")}</td>
              <td><span className={`badge ${STATUS_CARDAPIO[k.status].badge}`}>{STATUS_CARDAPIO[k.status].nome}</span></td>
              <td>{k.status === "publicado" && <Link className="small" href={`/nutricao/cozinha?data=${k.data}`}>cozinha</Link>}</td>
            </tr>
          ))}</tbody>
        </table></Acervo></div>
      )}
    </>
  );
}
