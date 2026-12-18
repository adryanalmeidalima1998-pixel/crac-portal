import { Acervo } from "@/components/acervo";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead, Vazio } from "@/components/ui";
import { moeda } from "@/lib/format";
import { permite } from "@/lib/permissoes";
import { CATEGORIAS_BEM, SITUACOES_BEM } from "@/lib/patrimonio/regras";
import { exigirArea } from "@/server/auth";
import { listarBens } from "@/server/patrimonio/bens";
import { locaisPatrimonio } from "@/server/patrimonio/imoveis";

export const metadata = { title: "Bens móveis" };

export default async function Bens({ searchParams }: { searchParams: Promise<{ q?: string; categoria?: string; situacao?: string; imovel?: string }> }) {
  const u = await exigirArea("patrimonio");
  if (!permite(u.perfil, "pat.patrimonio", "ver")) notFound();
  const sp = await searchParams;
  const [l, locais] = await Promise.all([listarBens(u, sp), locaisPatrimonio(u)]);
  const total = l.reduce((a, b) => a + (b.valor_aquisicao ?? 0), 0);
  return (
    <>
      <PageHead titulo="Bens móveis" kicker={`${l.length} bem(ns) · ${moeda(total)} em valor de aquisição`}>
        {permite(u.perfil, "pat.patrimonio", "cadastrar") && <Link className="btn" href="/patrimonio/bens/novo">Cadastrar bem</Link>}
      </PageHead>
      <form className="card toolbar no-print" style={{ marginBottom: 14, padding: 12 }}>
        <input name="q" placeholder="Descrição, código, plaqueta, série" defaultValue={sp.q ?? ""} aria-label="Buscar" />
        <select name="imovel" defaultValue={sp.imovel ?? ""} aria-label="Local"><option value="">Todos os locais</option><option value="sem">Sem local</option>{locais.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}</select>
        <select name="categoria" defaultValue={sp.categoria ?? ""} aria-label="Categoria"><option value="">Todas as categorias</option>{Object.entries(CATEGORIAS_BEM).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <select name="situacao" defaultValue={sp.situacao ?? ""} aria-label="Situação"><option value="">Ativos</option>{Object.entries(SITUACOES_BEM).map(([k, v]) => <option key={k} value={k}>{v.nome}</option>)}</select>
        <button className="btn btn-dark btn-sm">Filtrar</button>
      </form>
      {l.length === 0 ? <Vazio titulo="Nenhum bem encontrado" /> : (
        <div className="card table-wrap">
          <Acervo><table>
            <thead><tr><th>Código</th><th>Bem</th><th>Categoria</th><th>Local</th><th>Responsável</th><th>Situação</th><th className="num">Aquisição</th></tr></thead>
            <tbody>{l.map((b) => (
              <tr key={b.id}>
                <td><Link href={`/patrimonio/bens/${b.id}`}>{b.codigo}</Link>{b.plaqueta && <div className="small muted">plaqueta {b.plaqueta}</div>}</td>
                <td>{b.descricao}</td><td>{CATEGORIAS_BEM[b.categoria]}</td>
                <td className="small">{b.local_id ? <Link href={`/patrimonio/imoveis/${b.local_id}`}>{b.local}</Link> : <span className="muted">sem local</span>}</td>
                <td className="small">{b.responsavel ?? "-"}</td>
                <td><span className={`badge ${SITUACOES_BEM[b.situacao].badge}`}>{SITUACOES_BEM[b.situacao].nome}</span></td>
                <td className="num">{b.valor_aquisicao != null ? moeda(b.valor_aquisicao) : "-"}</td>
              </tr>
            ))}</tbody>
          </table></Acervo>
        </div>
      )}
    </>
  );
}
