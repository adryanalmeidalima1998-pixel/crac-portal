import { Acervo } from "@/components/acervo";
import { AtletaLink } from "@/components/atleta-link";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead } from "@/components/ui";
import { FormFis } from "@/components/fisiologia-forms";
import { data } from "@/lib/format";
import { formatar, METRICAS } from "@/lib/fisiologia/regras";
import { exigirArea } from "@/server/auth";
import { ErroFis, podeFis } from "@/server/fisiologia/comum";
import { obterSessaoGps } from "@/server/fisiologia/gps";

export const metadata = { title: "Sessão de GPS" };
const OK: Record<string, string> = { importada: "Sessão importada.", ja: "Esta prévia já tinha sido importada: nada foi duplicado." };
const EXTRAS: Record<string, string> = { mergulhos: "Mergulhos", carga_mergulho: "Carga de mergulho", saltos_alta: "Saltos (alta)", saltos_media: "Saltos (média)" };

/** Sessão: tabela por atleta (sessão inteira ou por bloco) e destaques (top 5 de cada métrica, como no Guarani). */
export default async function Sessao({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ bloco?: string; ok?: string }> }) {
  const u = await exigirArea("fisiologia");
  if (!podeFis(u, "fisiologia")) notFound();
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const s = await obterSessaoGps(u, id).catch((e) => { if (e instanceof ErroFis) notFound(); throw e; });
  const bloco = s.sessao.blocos.includes(sp.bloco ?? "") ? sp.bloco! : "";
  const linhas = s.linhas.filter((l) => l.bloco === bloco);
  const goleiros = s.sessao.goleiros;
  return (
    <>
      <PageHead titulo={s.sessao.titulo} kicker={`${s.sessao.equipe} · ${data(s.sessao.data)} · ${s.sessao.tipo}, ${s.sessao.periodo}${s.vinculo ? ` · ${s.vinculo}` : ""}`}>
        <Link className="btn btn-ghost" href="/fisiologia">Voltar</Link>
      </PageHead>
      {sp.ok && OK[sp.ok] && <p className="alert alert-success">{OK[sp.ok]}</p>}
      {s.sessao.blocos.length > 0 && (
        <div className="toolbar">
          <Link className="chip" aria-current={!bloco ? "true" : undefined} href={`/fisiologia/sessoes/${id}`}>Sessão inteira</Link>
          {s.sessao.blocos.map((b) => <Link key={b} className="chip" aria-current={bloco === b ? "true" : undefined} href={`/fisiologia/sessoes/${id}?bloco=${encodeURIComponent(b)}`}>{b}</Link>)}
        </div>
      )}
      <div className="card stack">
        <div className="card-head"><h2>{bloco || "Sessão inteira"}</h2><span className="small muted">{linhas.length} atletas</span></div>
        <div className="table-wrap"><Acervo><table>
          <thead><tr><th>Atleta</th><th>Posição</th><th className="num">Min</th>
            {(goleiros ? METRICAS.filter((m) => ["distancia", "aceleracoes", "desaceleracoes"].includes(m.chave)) : METRICAS).map((m) => <th key={m.chave} className="num">{m.rotulo}{m.unidade ? ` (${m.unidade})` : ""}</th>)}
            {goleiros && Object.values(EXTRAS).map((r) => <th key={r} className="num">{r}</th>)}</tr></thead>
          <tbody>{linhas.map((l) => (
            <tr key={l.atleta_id}>
              <td><AtletaLink id={l.atleta_id}>{l.nome}</AtletaLink></td><td className="small">{l.posicao ?? ""}</td><td className="num">{l.duracao_min ?? ""}</td>
              {(goleiros ? METRICAS.filter((m) => ["distancia", "aceleracoes", "desaceleracoes"].includes(m.chave)) : METRICAS).map((m) => <td key={m.chave} className="num">{l[m.chave].toLocaleString("pt-BR", { maximumFractionDigits: 1 })}</td>)}
              {goleiros && Object.keys(EXTRAS).map((k) => <td key={k} className="num">{l.extras?.[k]?.toLocaleString("pt-BR", { maximumFractionDigits: 1 }) ?? ""}</td>)}
            </tr>
          ))}</tbody>
        </table></Acervo></div>
      </div>
      {!goleiros && !bloco && (
        <div className="grid grid-3">
          {s.destaques.filter((d) => d.top.length).map((d) => (
            <div key={d.chave} className="card"><div className="card-head"><h2>{d.rotulo}</h2></div>
              <ol className="top-lista">{d.top.map((t) => <li key={t.atleta_id}><AtletaLink id={t.atleta_id}>{t.nome}</AtletaLink><strong>{formatar(t[d.chave], d.unidade)}</strong></li>)}</ol>
            </div>
          ))}
        </div>
      )}
      {podeFis(u, "importar") && (
        <details className="card"><summary className="small">Excluir esta sessão</summary>
          <FormFis campos={{ acao: "excluir_sessao", id }} rotulo="Excluir sessão" perigo confirmar="Excluir a sessão e todas as linhas de GPS?">
            <label>Motivo<input name="motivo" required minLength={5} maxLength={300} /></label>
          </FormFis>
        </details>
      )}
    </>
  );
}
