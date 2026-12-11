import { AtletaLink } from "@/components/atleta-link";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead, Vazio } from "@/components/ui";
import { data } from "@/lib/format";
import { addDias } from "@/lib/futebol/microciclo";
import { hojeBR } from "@/lib/periodo";
import { exigirLogin } from "@/server/auth";
import { podeSaude } from "@/server/saude/disponibilidade";
import { consultarTratamentos } from "@/server/saude/tratamentos";

export const metadata = { title: "Tratamentos do DM" };

const ROTA = "/saude/tratamentos";

function diaValido(s: string | undefined): s is string {
  if (!s || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(s)) return false;
  const dia = new Date(s + "T12:00:00Z");
  return Number.isFinite(dia.getTime()) && dia.toISOString().slice(0, 10) === s;
}

export default async function Tratamentos({ searchParams }: { searchParams: Promise<{
  equipe?: string; atleta?: string; de?: string; ate?: string; pagina?: string;
}> }) {
  const u = await exigirLogin();
  if (!podeSaude(u, "tratamentos")) notFound();
  const sp = await searchParams;
  const hoje = hojeBR().iso;
  const de = diaValido(sp.de) ? sp.de : addDias(hoje, -29);
  const ate = diaValido(sp.ate) ? sp.ate : hoje;
  const p = Number(sp.pagina);
  const pagina = Number.isSafeInteger(p) && p > 0 && p <= 1_000_000 ? p : 1;
  const atleta = sp.atleta ? Number(sp.atleta) : undefined;
  if (atleta !== undefined && (!Number.isSafeInteger(atleta) || atleta < 1 || atleta > 2_147_483_647)) notFound();
  const visao = await consultarTratamentos(u, { equipe: sp.equipe, atleta, de, ate, pagina });
  if (!visao) notFound();

  const porId = new Map(visao.atletas.map((a) => [a.id, a]));
  const href = (n: number) => {
    const qs = new URLSearchParams({ de, ate, pagina: String(n) });
    if (sp.equipe) qs.set("equipe", sp.equipe);
    if (visao.atleta) qs.set("atleta", String(visao.atleta));
    return `${ROTA}?${qs}#atendimentos`;
  };

  return (
    <div className="stack">
      <PageHead titulo="Tratamentos do DM" kicker="Consulta de condutas e atendimentos">
        <Link className="btn btn-ghost" href="/saude/disponibilidade">Disponibilidade</Link>
      </PageHead>

      {visao.equipes.length === 0 ? <Vazio titulo="Nenhuma equipe vinculada a este acesso" /> : <>
        <form className="card toolbar" action={ROTA}>
          <label>Equipe
            <select name="equipe" defaultValue={sp.equipe ?? ""}>
              <option value="">Todas as minhas equipes</option>
              {visao.equipes.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}
            </select>
          </label>
          <label>Atleta
            <select name="atleta" defaultValue={visao.atleta ?? ""}>
              <option value="">Todos</option>
              {visao.atletas.map((a) => <option key={a.id} value={a.id}>{a.nome} · {a.equipe}</option>)}
            </select>
          </label>
          <label>Atendimentos de<input type="date" name="de" defaultValue={de} /></label>
          <label>Atendimentos até<input type="date" name="ate" defaultValue={ate} /></label>
          <button className="btn">Filtrar</button>
          <Link className="btn btn-ghost" href={ROTA}>Limpar</Link>
        </form>

        <section aria-labelledby="t-tratamentos" className="stack">
          <h2 id="t-tratamentos" className="secao-titulo">Acompanhamentos em andamento</h2>
          {visao.acompanhamentos.length === 0 ? <Vazio titulo="Nenhum acompanhamento em andamento" /> : (
            <div className="grid grid-2">
              {visao.acompanhamentos.map((c) => {
                const a = porId.get(c.atleta_id)!;
                return (
                  <article key={c.id} className="card stack">
                    <div className="card-head" style={{ marginBottom: 0 }}>
                      <h3><AtletaLink id={a.id}>{a.nome}</AtletaLink></h3>
                      <span className="badge badge-info">{c.status || "Tratamento"}</span>
                    </div>
                    <dl className="titulo-cab">
                      <div><dt>Equipe</dt><dd>{a.equipe}</dd></div>
                      <div><dt>Fase</dt><dd>{c.estagio || "A definir"}</dd></div>
                      <div><dt>Início do acompanhamento</dt><dd>{c.data_entrada ? data(c.data_entrada) : "A definir"}</dd></div>
                      <div><dt>Previsão de retorno</dt><dd>{c.previsao_retorno ? data(c.previsao_retorno) : "A definir"}</dd></div>
                    </dl>
                    <div><h4 style={{ margin: "0 0 4px" }}>Conduta do tratamento</h4>
                      <p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{c.conduta || "Conduta a registrar"}</p>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        <section id="atendimentos" aria-labelledby="t-atendimentos" className="stack">
          <h2 id="t-atendimentos" className="secao-titulo">Atendimentos registrados</h2>
          {de > ate ? <p className="alert alert-error">A data inicial deve ser anterior ou igual à final.</p> : visao.atendimentos.length === 0
            ? <Vazio titulo="Nenhum atendimento com esses filtros" />
            : <div className="card table-wrap"><table>
              <thead><tr><th>Data</th><th>Atleta</th><th>Trabalho realizado</th><th>Período</th><th>Pré ou pós-treino</th></tr></thead>
              <tbody>{visao.atendimentos.map((l) => (
                <tr key={l.id}>
                  <td>{l.data ? data(l.data) : "Sem data"}</td>
                  <td><AtletaLink id={l.atleta_id}>{porId.get(l.atleta_id)?.nome}</AtletaLink><div className="small muted">{porId.get(l.atleta_id)?.equipe}</div></td>
                  <td>{l.tipo_trabalho || "A classificar"}</td>
                  <td>{l.periodo || "—"}</td>
                  <td>{l.pre_pos || "—"}</td>
                </tr>
              ))}</tbody>
            </table></div>}
          {(pagina > 1 || visao.temProxima) && <nav aria-label="Páginas de atendimentos" className="toolbar">
            {pagina > 1 && <Link className="btn btn-ghost" href={href(pagina - 1)}>Anterior</Link>}
            <span className="small">Página {pagina}</span>
            {visao.temProxima && <Link className="btn btn-ghost" href={href(pagina + 1)}>Próxima</Link>}
          </nav>}
        </section>
      </>}
    </div>
  );
}
