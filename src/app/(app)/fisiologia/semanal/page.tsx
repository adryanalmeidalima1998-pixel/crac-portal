import { Acervo } from "@/components/acervo";
import { AtletaLink } from "@/components/atleta-link";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead, Vazio } from "@/components/ui";
import { data } from "@/lib/format";
import { formatar, inicioDaSemana, METRICAS, somarDias } from "@/lib/fisiologia/regras";
import { hojeBR } from "@/lib/periodo";
import { exigirArea } from "@/server/auth";
import { equipesFis, podeFis } from "@/server/fisiologia/comum";
import { semanalGps } from "@/server/fisiologia/gps";

export const metadata = { title: "Acumulado semanal" };
const DIA = /^\d{4}-\d{2}-\d{2}$/;

/** Acumulado do período por atleta, como o semanal do Guarani: de segunda até hoje por padrão, sem goleiros. */
export default async function Semanal({ searchParams }: { searchParams: Promise<{ de?: string; ate?: string; equipe?: string; goleiros?: string }> }) {
  const u = await exigirArea("fisiologia");
  if (!podeFis(u, "fisiologia")) notFound();
  const sp = await searchParams;
  const hoje = hojeBR().iso;
  const de = sp.de && DIA.test(sp.de) ? sp.de : inicioDaSemana(hoje);
  const ate = sp.ate && DIA.test(sp.ate) ? sp.ate : hoje;
  const equipes = await equipesFis(u);
  const equipe = equipes.some((e) => e.id === sp.equipe) ? sp.equipe! : null;
  const goleiros = sp.goleiros === "1";
  const r = await semanalGps(u, { de, ate, equipe, goleiros });
  const q = (p: Record<string, string>) => `/fisiologia/semanal?${new URLSearchParams({ de, ate, ...(equipe ? { equipe } : {}), ...(goleiros ? { goleiros: "1" } : {}), ...p })}`;
  const total = METRICAS.map((m) => ({ ...m, v: m.chave === "vel_max" ? Math.max(0, ...r.atletas.map((a) => a.vel_max)) : r.atletas.reduce((a, b) => a + b[m.chave], 0) / Math.max(r.atletas.length, 1) }));
  return (
    <>
      <PageHead titulo="Acumulado semanal" kicker={`${data(de)} a ${data(ate)} · ${r.sessoes} sessões`}>
        <a className="btn btn-ghost" href={`/api/fisiologia/semanal?${new URLSearchParams({ de, ate, ...(equipe ? { equipe } : {}), ...(goleiros ? { goleiros: "1" } : {}) })}`}>Exportar CSV</a>
      </PageHead>
      <form className="card form-row" method="get">
        <label>De<input type="date" name="de" defaultValue={de} /></label>
        <label>Até<input type="date" name="ate" defaultValue={ate} /></label>
        <label>Equipe<select name="equipe" defaultValue={equipe ?? ""}><option value="">Todas</option>{equipes.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}</select></label>
        <label className="small" style={{ alignSelf: "end" }}><input type="checkbox" name="goleiros" value="1" defaultChecked={goleiros} /> Incluir sessões de goleiros</label>
        <div className="toolbar" style={{ alignSelf: "end" }}><button className="btn btn-sm">Filtrar</button>
          <Link className="btn btn-ghost btn-sm" href={q({ de: somarDias(inicioDaSemana(de), -7), ate: somarDias(inicioDaSemana(de), -1) })}>Semana anterior</Link></div>
      </form>
      {!r.atletas.length ? <Vazio titulo="Sem GPS no período" /> : (
        <>
          <div className="grid grid-4">{total.filter((t) => ["distancia", "hsr", "sprint", "vel_max"].includes(t.chave)).map((t) => (
            <div key={t.chave} className="card kpi"><span className="small muted">{t.chave === "vel_max" ? "Maior velocidade" : `${t.rotulo}, média por atleta`}</span><strong style={{ fontSize: "1.3rem" }}>{formatar(Math.round(t.v * 10) / 10, t.unidade)}</strong></div>
          ))}</div>
          <div className="card"><div className="table-wrap"><Acervo matriz><table>
            <thead><tr><th>Atleta</th><th>Posição</th><th className="num">Sessões</th>{METRICAS.map((m) => <th key={m.chave} className="num">{m.rotulo}{m.unidade ? ` (${m.unidade})` : ""}</th>)}</tr></thead>
            <tbody>{r.atletas.map((a) => (
              <tr key={a.atleta_id} data-atleta={a.atleta_id}>
                <td><AtletaLink id={a.atleta_id}>{a.nome}</AtletaLink></td><td className="small">{a.posicao ?? ""}</td><td className="num">{a.sessoes}</td>
                {METRICAS.map((m) => <td key={m.chave} className="num" data-metrica={m.chave}>{a[m.chave].toLocaleString("pt-BR", { maximumFractionDigits: 1 })}</td>)}
              </tr>
            ))}</tbody>
          </table></Acervo></div></div>
          <p className="small muted">Soma da sessão inteira de cada treino e jogo (os blocos não entram para não contar duas vezes). Velocidade máxima é o pico do período.</p>
        </>
      )}
    </>
  );
}
