import { Acervo } from "@/components/acervo";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead, Vazio } from "@/components/ui";
import { permite } from "@/lib/permissoes";
import { CATEGORIAS_IMOVEL, SITUACOES_IMOVEL, VINCULOS } from "@/lib/patrimonio/regras";
import { exigirArea } from "@/server/auth";
import { listarImoveis } from "@/server/patrimonio/imoveis";

export const metadata = { title: "Imóveis e espaços" };

export default async function Imoveis({ searchParams }: { searchParams: Promise<{ q?: string; situacao?: string; categoria?: string; espacos?: string }> }) {
  const u = await exigirArea("patrimonio");
  if (!permite(u.perfil, "pat.patrimonio", "ver")) notFound();
  const sp = await searchParams;
  const l = await listarImoveis(u, { q: sp.q, situacao: sp.situacao, categoria: sp.categoria, espacos: sp.espacos === "1" });
  return (
    <>
      <PageHead titulo="Imóveis e espaços" kicker="CRAC Propriedades: cadastro, vínculo, responsável e situação">
        {permite(u.perfil, "pat.patrimonio", "cadastrar") && <Link className="btn" href="/patrimonio/imoveis/novo">Cadastrar imóvel</Link>}
      </PageHead>
      <form className="card toolbar no-print" style={{ marginBottom: 14, padding: 12 }}>
        <input name="q" placeholder="Nome, código, endereço, matrícula" defaultValue={sp.q ?? ""} aria-label="Buscar" />
        <select name="categoria" defaultValue={sp.categoria ?? ""} aria-label="Categoria"><option value="">Todas as categorias</option>{Object.entries(CATEGORIAS_IMOVEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <select name="situacao" defaultValue={sp.situacao ?? ""} aria-label="Situação"><option value="">Todas as situações</option>{Object.entries(SITUACOES_IMOVEL).map(([k, v]) => <option key={k} value={k}>{v.nome}</option>)}</select>
        <label style={{ flexDirection: "row", alignItems: "center", gap: 6 }}><input type="checkbox" name="espacos" value="1" defaultChecked={sp.espacos === "1"} /> Mostrar espaços</label>
        <button className="btn btn-dark btn-sm">Filtrar</button>
      </form>
      {l.length === 0 ? <Vazio titulo="Nenhum imóvel encontrado"><p className="small">Cadastre o estádio, o CT, a sede e os espaços que o clube usa ou aluga.</p></Vazio> : (
        <div className="card table-wrap">
          <Acervo><table>
            <thead><tr><th>Código</th><th>Imóvel</th><th>Categoria</th><th>Vínculo</th><th>Responsável</th><th>Situação</th><th className="num">Espaços</th><th className="num">Bens</th><th className="num">Locações</th><th className="num">Manut.</th><th className="num">Docs</th></tr></thead>
            <tbody>{l.map((i) => (
              <tr key={i.id}>
                <td>{i.codigo}</td>
                <td><Link href={`/patrimonio/imoveis/${i.id}`}>{i.pai ? <span className="small muted">{i.pai} &gt; </span> : null}{i.nome}</Link>{i.cidade && <div className="small muted">{i.cidade}{i.uf ? `/${i.uf}` : ""}</div>}</td>
                <td>{CATEGORIAS_IMOVEL[i.categoria]}</td>
                <td>{VINCULOS[i.tipo_vinculo]}{i.proprietario ? <div className="small muted">{i.proprietario}</div> : null}</td>
                <td className="small">{i.responsavel ?? "-"}</td>
                <td><span className={`badge ${SITUACOES_IMOVEL[i.situacao].badge}`}>{SITUACOES_IMOVEL[i.situacao].nome}</span></td>
                <td className="num">{i.espacos}</td><td className="num">{i.bens}</td><td className="num">{i.locacoes}</td>
                <td className="num">{i.manutencoes_abertas || "-"}</td>
                <td className="num">{i.docs_alerta ? <span className="badge badge-atencao">{i.docs_alerta}</span> : "-"}</td>
              </tr>
            ))}</tbody>
          </table></Acervo>
        </div>
      )}
    </>
  );
}
