import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead, Vazio } from "@/components/ui";
import { data } from "@/lib/format";
import { permite } from "@/lib/permissoes";
import { exigirArea } from "@/server/auth";
import { SLOTS, elenco, minhasEquipes } from "@/server/futebol/elenco";
import { disponibilidade, podeSaude } from "@/server/saude/disponibilidade";
import { SITUACOES } from "@/lib/saude/disponibilidade";

export async function ElencoDaEquipe({ sp }: { sp: { tipo?: string; equipe?: string } }) {
  const u = await exigirArea("elenco");
  if (!permite(u.perfil, "fut.futebol", "ver")) notFound();
  const tipo = sp.tipo === "base" ? "base" : sp.tipo === "profissional" ? "profissional" : null;
  const eqs = (await minhasEquipes(u)).filter((e) => !tipo || e.tipo === tipo);
  const equipe = eqs.find((e) => e.id === sp.equipe) ?? eqs[0];
  if (!equipe) return (<><PageHead titulo={tipo === "base" ? "Base" : "Profissional"} /><Vazio titulo="Nenhuma equipe sua aqui"><p className="small">Você vê só as equipes em que está na comissão técnica.</p></Vazio></>);
  const l = await elenco(u, [equipe.id]);
  // Etapa 10: a disponibilidade do DM (só situação e previsão) aparece no elenco para o planejamento.
  const disp = new Map((podeSaude(u, "disponibilidade") ? await disponibilidade(u, { equipe: equipe.id }) : []).map((d) => [d.atleta_id, d]));
  const Disp = ({ id }: { id: number }) => { const d = disp.get(id); return d && d.situacao !== "disponivel" ? <span className={`disp disp-${d.situacao}`} style={{ marginLeft: 4 }} title={d.previsao_retorno ? `Retorno previsto ${data(d.previsao_retorno)}` : undefined}>{SITUACOES[d.situacao]}</span> : null; };
  return (
    <>
      <PageHead titulo={equipe.nome} kicker={`${tipo === "base" ? "Categorias de base" : equipe.tipo === "base" ? "Base" : "Profissional"} · ${l.length} atleta(s)${equipe.funcao ? " · você está na comissão" : ""}`}>
        {permite(u.perfil, "fut.futebol", "cadastrar") && <Link className="btn btn-ghost" href="/elenco">Cadastro do elenco</Link>}
        <Link className="btn btn-ghost" href={`/futebol?equipe=${equipe.id}`}>Agenda</Link>
        {podeSaude(u, "disponibilidade") && <Link className="btn btn-ghost" href={`/saude/disponibilidade?equipe=${equipe.id}`}>Disponibilidade</Link>}
      </PageHead>
      {eqs.length > 1 && <div className="toolbar no-print" style={{ marginBottom: 12 }}>
        {eqs.map((e) => <Link key={e.id} className="chip" aria-current={e.id === equipe.id ? "true" : undefined} href={`${tipo ? `/futebol/${tipo}` : "/futebol/elenco"}?equipe=${e.id}`}>{e.nome}</Link>)}
      </div>}
      {l.length === 0 ? <Vazio titulo="Nenhum atleta nesta equipe" /> : (
        <>
          <div className="campo-grid" style={{ marginBottom: 14 }}>
            {SLOTS.map((s) => {
              const at = l.filter((a) => a.slot === s.id);
              return (
                <div key={s.id} className="campo-caixa">
                  <h3>{s.label}</h3>
                  {at.length ? at.map((a) => <div key={a.id}><Link href={`/futebol/atletas/${a.id}`}>{a.numero != null ? `${a.numero} · ` : ""}{a.nome}</Link>{a.promovido && <span className="badge badge-info" style={{ marginLeft: 4 }}>promovido</span>}<Disp id={a.id} /></div>)
                    : <span className="small muted">-</span>}
                </div>
              );
            })}
            {l.some((a) => !a.slot) && <div className="campo-caixa"><h3>Sem posição definida</h3>{l.filter((a) => !a.slot).map((a) => <div key={a.id}><Link href={`/futebol/atletas/${a.id}`}>{a.nome}</Link></div>)}</div>}
          </div>
          <div className="card table-wrap"><table>
            <thead><tr><th>Nº</th><th>Atleta</th><th>Posição</th><th className="num">Idade</th><th>Pé</th><th>Na equipe desde</th><th>Contrato até</th></tr></thead>
            <tbody>{l.map((a) => (
              <tr key={a.id} style={a.ativo ? undefined : { opacity: 0.55 }}>
                <td>{a.numero ?? "-"}</td><td><Link href={`/futebol/atletas/${a.id}`}>{a.nome}</Link><Disp id={a.id} /></td><td>{a.posicao ?? "-"}</td><td className="num">{a.idade ?? "-"}</td>
                <td>{a.pe_dominante ?? "-"}</td><td>{data(a.desde)} <span className="small muted">({a.temporada})</span></td><td>{a.contrato_fim ? data(a.contrato_fim) : "-"}</td>
              </tr>
            ))}</tbody>
          </table></div>
        </>
      )}
    </>
  );
}
