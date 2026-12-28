import { permite } from "@/lib/permissoes";
import { BoletimFisio } from "@/components/boletim-fisio";
import { boletim } from "@/server/saude/boletim";
import { Acervo } from "@/components/acervo";
import { AtletaLink } from "@/components/atleta-link";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead, Vazio } from "@/components/ui";
import { data } from "@/lib/format";
import { SITUACOES } from "@/lib/saude/disponibilidade";
import { urlFotoAtleta } from "@/lib/futebol/fotos";
import { exigirArea, pode } from "@/server/auth";
import { disponibilidade, podeSaude } from "@/server/saude/disponibilidade";
import { equipesFis } from "@/server/fisiologia/comum";

export const metadata = { title: "Disponibilidade" };

/**
 * Disponibilidade esportiva para o planejamento: só situação e previsão de retorno, lidas no servidor pela
 * consulta própria. A comissão vê as equipes em que está; quem é do DM abre o caso no departamento médico.
 */
export default async function Disponibilidade({ searchParams }: { searchParams: Promise<{ equipe?: string; vinculos?: string }> }) {
  const u = await exigirArea("fisiologia");
  if (!podeSaude(u, "disponibilidade")) notFound();
  const sp = await searchParams;
  const equipes = await equipesFis(u);
  const equipe = equipes.some((e) => e.id === sp.equipe) ? sp.equipe! : null;
  const [lista, informe] = await Promise.all([disponibilidade(u, { equipe }), boletim(u, equipe)]);
  const cont = { indisponivel: 0, restrito: 0, disponivel: 0 };
  for (const l of lista) cont[l.situacao]++;
  // A foto sai pela rota de fotos (áreas de elenco e DM); para os demais perfis fica a sigla do nome.
  const comFoto = pode(u, "elenco") || pode(u, "dm");
  const grupos = [...new Set(lista.map((l) => l.equipe ?? "Sem equipe"))];
  return (
    <>
      <PageHead titulo="Disponibilidade" kicker="Situação esportiva por equipe">
        <a className="btn btn-ghost" href={`/api/saude/disponibilidade?formato=csv${equipe ? `&equipe=${equipe}` : ""}`}>Exportar CSV</a>
        {podeSaude(u, "tratamentos") && <Link className="btn btn-ghost" href={`/saude/tratamentos${equipe ? `?equipe=${equipe}` : ""}`}>Tratamentos do DM</Link>}
        {pode(u, "dm") && <Link className="btn btn-ghost" href="/dm">Departamento médico</Link>}
      </PageHead>
      <div className="toolbar">
        <Link className="chip" aria-current={!equipe ? "true" : undefined} href="/saude/disponibilidade">Todas</Link>
        {equipes.map((e) => <Link key={e.id} className="chip" aria-current={equipe === e.id ? "true" : undefined} href={`/saude/disponibilidade?equipe=${e.id}`}>{e.nome}</Link>)}
      </div>
      {sp.vinculos && informe && !informe.erro && informe.opcoes.length > 0 && <p role="status">{sp.vinculos==="ok" ? "Vínculos atualizados." : "Nenhuma alteração salva. Confira as seleções, nomes repetidos ou mudanças feitas por outro usuário."}</p>}
      <BoletimFisio dados={informe} dm={lista} verElenco={pode(u,"elenco") && permite(u.perfil,"fut.futebol","ver")} />
      {informe && <h2>Disponibilidade registrada pelo DM</h2>}
      <div className="grid grid-3">
        <div className="card kpi"><span className="small muted">Indisponíveis</span><strong style={{ fontSize: "1.6rem", color: "var(--danger)" }}>{cont.indisponivel}</strong></div>
        <div className="card kpi"><span className="small muted">Treinam com restrição</span><strong style={{ fontSize: "1.6rem", color: "var(--warning)" }}>{cont.restrito}</strong></div>
        <div className="card kpi"><span className="small muted">Disponíveis</span><strong style={{ fontSize: "1.6rem", color: "var(--success)" }}>{cont.disponivel}</strong></div>
      </div>
      {!lista.length ? <Vazio titulo="Nenhum atleta nas suas equipes" /> : grupos.map((g) => (
        <div key={g} className="card stack">
          <div className="card-head"><h2>{g}</h2></div>
          <div className="table-wrap"><Acervo><table>
            <thead><tr><th>Atleta</th><th>Posição</th><th>Situação</th><th>Previsão de retorno</th><th>Atualizado</th></tr></thead>
            <tbody>{lista.filter((l) => (l.equipe ?? "Sem equipe") === g).sort((a, b) => ["indisponivel", "restrito", "disponivel"].indexOf(a.situacao) - ["indisponivel", "restrito", "disponivel"].indexOf(b.situacao)).map((l) => (
              <tr id={"atleta-"+l.atleta_id} key={l.atleta_id} data-atleta={l.atleta_id}>
                <td>{comFoto && urlFotoAtleta(l.foto_id) ? <img className="foto-atleta" src={urlFotoAtleta(l.foto_id)!} alt="" loading="lazy" width={42} height={42} /> : null}<AtletaLink id={l.atleta_id}>{l.nome}</AtletaLink></td>
                <td className="small">{l.posicao ?? ""}</td>
                <td><span className={`disp disp-${l.situacao}`}>{SITUACOES[l.situacao]}</span></td>
                <td>{l.previsao_retorno ? data(l.previsao_retorno) : ""}</td>
                <td className="small muted">{l.atualizado_em ? data(l.atualizado_em) : ""}</td>
              </tr>
            ))}</tbody>
          </table></Acervo></div>
        </div>
      ))}
      <p className="small muted">A situação vem dos casos abertos no departamento médico: o DM pode fixá-la no caso; sem isso, vale a regra pelo status e estágio do tratamento. Diagnóstico, evolução e notas clínicas ficam só com os perfis de saúde.</p>
    </>
  );
}
