import { Acervo } from "@/components/acervo";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead, Vazio } from "@/components/ui";
import { data } from "@/lib/format";
import { formatar, inicioDaSemana } from "@/lib/fisiologia/regras";
import { hojeBR } from "@/lib/periodo";
import { exigirArea } from "@/server/auth";
import { elencoAtivo, equipesFis, podeFis } from "@/server/fisiologia/comum";
import { pode } from "@/server/auth";
import { pendenciasLiberacao } from "@/server/saude/ficha-clinica";
import { DorEmTeste } from "@/components/dor-em-teste";
import { listarSessoesGps, previasAbertas, semanalGps } from "@/server/fisiologia/gps";
import { bemEstarDoDia } from "@/server/fisiologia/bemestar";
import { atualizarFormularioCrac } from "@/server/fisiologia/formulario-crac";

export const metadata = { title: "Fisiologia" };
const OK: Record<string, string> = { excluida: "Sessão excluída. O arquivo pode ser importado de novo." };

/** Painel da Fisiologia (como a página inicial do Guarani): semana, bem-estar de hoje e sessões de GPS. */
export default async function Painel({ searchParams }: { searchParams: Promise<{ equipe?: string; ok?: string }> }) {
  const u = await exigirArea("fisiologia");
  if (!podeFis(u, "fisiologia")) notFound();
  const sp = await searchParams;
  const equipes = await equipesFis(u);
  const equipe = equipes.some((e) => e.id === sp.equipe) ? sp.equipe! : null;
  const hoje = hojeBR().iso, ini = inicioDaSemana(hoje);
  const registraDor = pode(u, "fisiologia", "editar");
  const [sessoes, semana, bem, previas, pendencias, atletas] = await Promise.all([
    listarSessoesGps(u, { equipe, limite: 60 }), semanalGps(u, { de: ini, ate: hoje, equipe }),
    atualizarFormularioCrac(u).then(() => bemEstarDoDia(u, hoje, equipe)),
    podeFis(u, "importar") ? previasAbertas(u) : Promise.resolve([]),
    pendenciasLiberacao().catch(() => []),
    registraDor ? elencoAtivo(u) : Promise.resolve([]),
  ]);
  const media = semana.atletas.length ? semana.atletas.reduce((a, b) => a + b.distancia, 0) / semana.atletas.length : 0;
  const alerta = bem.filter((b) => b.pre?.faixa === "atencao" || b.pre?.faixa === "critico").length;
  return (
    <>
      <PageHead titulo="Fisiologia" kicker="GPS, bem-estar, PSE e maturação">
        <Link className="btn" href="/fisiologia/bem-estar">Bem-estar e PSE</Link>
        {podeFis(u, "importar") && <Link className="btn" href="/fisiologia/importar">Importar GPS</Link>}
        <Link className="btn btn-ghost" href="/fisiologia/semanal">Acumulado semanal</Link>
        {podeFis(u,"importar") && <Link className="btn btn-ghost" href="/operacao/piloto">Piloto</Link>}
      </PageHead>
      {sp.ok && OK[sp.ok] && <p className="alert alert-success">{OK[sp.ok]}</p>}
      {equipes.length > 1 && (
        <div className="toolbar">
          <Link className="chip" aria-current={!equipe ? "true" : undefined} href="/fisiologia">Todas</Link>
          {equipes.map((e) => <Link key={e.id} className="chip" aria-current={equipe === e.id ? "true" : undefined} href={`/fisiologia?equipe=${e.id}`}>{e.nome}</Link>)}
        </div>
      )}
      {previas.length > 0 && (
        <div className="alert alert-info">Importações aguardando conferência: {previas.map((p, i) => (
          <span key={p.id}>{i ? ", " : ""}<Link href={p.tipo === "gps" ? `/fisiologia/importar/${p.id}` : `/fisiologia/bem-estar/importar/${p.id}`}>{p.arquivo_nome ?? "arquivo"} ({p.criado_em})</Link></span>
        ))}</div>
      )}
      <div className="grid grid-4">
        <div className="card kpi"><span className="small muted">Sessões na semana</span><strong style={{ fontSize: "1.5rem" }}>{semana.sessoes}</strong><span className="small muted">desde {data(ini)}</span></div>
        <div className="card kpi"><span className="small muted">Distância média por atleta</span><strong style={{ fontSize: "1.5rem" }}>{formatar(Math.round(media), "m")}</strong><span className="small muted">{semana.atletas.length} atletas</span></div>
        <div className="card kpi"><span className="small muted">Bem-estar respondido hoje</span><strong style={{ fontSize: "1.5rem" }}>{bem.filter((b) => b.pre).length}</strong><Link className="small" href="/fisiologia/bem-estar">Ver o dia</Link></div>
        <div className="card kpi"><span className="small muted">Em atenção ou crítico hoje</span><strong style={{ fontSize: "1.5rem", color: alerta ? "var(--warning)" : undefined }}>{alerta}</strong></div>
      </div>
      <DorEmTeste atletas={atletas.map((a) => ({ id: a.id, nome: a.nome }))} pendencias={pendencias} hoje={hoje} podeRegistrar={registraDor} />
      <div className="card stack">
        <div className="card-head"><h2>Sessões de GPS</h2></div>
        {!sessoes.length ? <Vazio titulo="Nenhuma sessão importada">{podeFis(u, "importar") ? "Importe o CSV do Catapult em Importar GPS." : "As sessões aparecem aqui quando a fisiologia importar o GPS."}</Vazio> : (
          <div className="table-wrap"><Acervo><table>
            <thead><tr><th>Data</th><th>Sessão</th><th>Equipe</th><th>Tipo</th><th className="num">Atletas</th><th className="num">Distância média</th></tr></thead>
            <tbody>{sessoes.map((s) => (
              <tr key={s.id}>
                <td>{data(s.data)}</td><td><Link href={`/fisiologia/sessoes/${s.id}`}>{s.titulo}</Link><div className="small muted">{s.periodo}{s.blocos.length ? ` · ${s.blocos.length} blocos` : ""}</div></td>
                <td className="small">{s.equipe}</td><td className="small">{s.tipo}</td><td className="num">{s.atletas}</td><td className="num">{formatar(s.distancia_media, "m")}</td>
              </tr>
            ))}</tbody>
          </table></Acervo></div>
        )}
      </div>
    </>
  );
}
