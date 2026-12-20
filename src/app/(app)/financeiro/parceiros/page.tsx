import { Acervo } from "@/components/acervo";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead, Vazio } from "@/components/ui";
import { AtletaLink } from "@/components/atleta-link";
import { ImportarContrapartes } from "@/components/parceiro-form";
import { permite } from "@/lib/permissoes";
import { exigirLogin } from "@/server/auth";
import { listarParceiros, PAPEIS } from "@/server/cadastros";

export const metadata = { title: "Parceiros" };
const doc = (d: string | null) =>
  !d ? "-" : d.length === 11 ? d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4") : d.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, "$1.$2.$3/$4-$5");

/** Cadastro único de pessoas e empresas: fornecedores, clientes, patrocinadores, atletas... */
export default async function Parceiros({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const u = await exigirLogin();
  if (!permite(u.perfil, "cad.parceiros", "ver")) notFound();
  const sp = await searchParams;
  const lista = await listarParceiros(u, { q: sp.q, papel: sp.papel, inativos: sp.inativos === "1" });
  const nomePapel = Object.fromEntries(PAPEIS.map((p) => [p.id, p.nome]));
  const inclui = permite(u.perfil, "cad.parceiros", "incluir");
  return (
    <>
      <PageHead titulo={sp.papel==="fornecedor"?"Fornecedores":"Parceiros"} kicker="Cadastro único de fornecedores, clientes, patrocinadores, atletas e demais">
        {sp.papel==="fornecedor" && ["admin","compras","presidencia"].includes(u.perfil) && <Link href="/compras/fornecedores" className="btn btn-ghost">Habilitação</Link>}
        {inclui && <ImportarContrapartes />}
        {inclui && <Link className="btn" href="/financeiro/parceiros/novo">Novo parceiro</Link>}
      </PageHead>
      <form className="card toolbar no-print" style={{ marginBottom: 14, padding: 12 }}>
        <input name="q" placeholder="Nome, fantasia ou CPF/CNPJ" defaultValue={sp.q ?? ""} style={{ minWidth: 240 }} aria-label="Buscar" />
        <select name="papel" defaultValue={sp.papel ?? ""} aria-label="Papel">
          <option value="">Todos os papéis</option>
          {PAPEIS.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
        </select>
        <label style={{ flexDirection: "row", alignItems: "center", gap: 6 }}><input type="checkbox" name="inativos" value="1" defaultChecked={sp.inativos === "1"} /> Incluir inativos</label>
        <button className="btn btn-dark btn-sm">Filtrar</button>
        <Link className="btn btn-ghost btn-sm" href="/financeiro/parceiros">Limpar</Link>
      </form>
      {lista.length === 0 ? <Vazio titulo="Nenhum parceiro encontrado" /> : (
        <div className="card table-wrap">
          <Acervo nome="parceiros" buscaExterna><table>
            <thead><tr><th>Nome</th><th>CPF / CNPJ</th><th>Papéis</th><th>Cidade</th><th className="num">Títulos</th><th>Situação</th></tr></thead>
            <tbody>
              {lista.map((p) => (
                <tr key={p.id}>
                  <td className="ellipsis">{p.atleta_id ? <>
                    <AtletaLink id={p.atleta_id}><strong>{p.nome}</strong></AtletaLink>
                    <div className="small muted"><Link href={`/financeiro/parceiros/${p.id}`}>Cadastro de parceiro</Link></div>
                  </> : <Link href={`/financeiro/parceiros/${p.id}`}><strong>{p.nome}</strong></Link>}{p.nome_fantasia && <div className="small muted">{p.nome_fantasia}</div>}</td>
                  <td className="num small">{doc(p.documento)}</td>
                  <td className="small">{p.papeis.map((x) => nomePapel[x] ?? x).join(", ")}</td>
                  <td className="small">{[p.cidade, p.uf].filter(Boolean).join("/") || "-"}</td>
                  <td className="num">{p.titulos}</td>
                  <td>{p.ativo ? <span className="badge badge-ok">Ativo</span> : <span className="badge badge-muted">Inativo</span>}</td>
                </tr>
              ))}
            </tbody>
          </table></Acervo>
        </div>
      )}
    </>
  );
}
