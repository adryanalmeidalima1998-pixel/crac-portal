import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead } from "@/components/ui";
import { data } from "@/lib/format";
import { FAIXAS, formatar, inicioDaSemana, METRICAS, somarDias } from "@/lib/fisiologia/regras";
import { SITUACOES } from "@/lib/saude/disponibilidade";
import { hojeBR } from "@/lib/periodo";
import { query } from "@/server/db";
import { exigirArea } from "@/server/auth";
import { ErroFis, exigirAtleta, podeFis } from "@/server/fisiologia/comum";
import { gpsDoAtleta } from "@/server/fisiologia/gps";
import { bemEstarDoAtleta } from "@/server/fisiologia/bemestar";
import { avaliacoesDoAtleta } from "@/server/fisiologia/maturacao";
import { disponibilidade } from "@/server/saude/disponibilidade";

export const metadata = { title: "Atleta: fisiologia" };

/**
 * Visão do atleta na Fisiologia (como a página de atletas do Guarani): disponibilidade, carga das últimas
 * semanas, sessões, bem-estar e maturação. Recuperação pós-jogo (CMJ e força, com basais) só para fisiologia,
 * saúde e administrador; PCR (marcador laboratorial), só para quem tem o prontuário.
 */
export default async function AtletaFis({ params }: { params: Promise<{ id: string }> }) {
  const u = await exigirArea("fisiologia");
  if (!podeFis(u, "fisiologia")) notFound();
  const id = Number((await params).id);
  const a = await exigirAtleta(u, id).catch((e) => { if (e instanceof ErroFis) notFound(); throw e; });
  const prof = podeFis(u, "bem_estar"), clinico = podeFis(u, "clinico");
  const hoje = hojeBR().iso;
  const [gps, bem, mat, disp, rec, basais] = await Promise.all([
    gpsDoAtleta(u, id, 40), bemEstarDoAtleta(u, id, 28), avaliacoesDoAtleta(u, id),
    podeFis(u, "disponibilidade") ? disponibilidade(u) : Promise.resolve([]),
    prof ? query<{ partida: string; data_partida: string; recuperacao: string | null; cmj: string | null; cmj_valor: number | null; pcr: string | null; forca: string | null; forca_queda_pct: number | null }>(
      `SELECT partida, data_partida::text data_partida, recuperacao, cmj, cmj_valor::float cmj_valor, pcr, forca, forca_queda_pct::float forca_queda_pct FROM status_recuperacao
       WHERE atleta_id = $1 OR (atleta_id IS NULL AND lower(btrim(jogador)) = lower(btrim($2))) ORDER BY data_partida DESC LIMIT 5`, [id, a.nome]) : Promise.resolve([]),
    prof ? query<{ cmj: number | null; pcr: number | null; forca: number | null }>(
      `SELECT (SELECT basal::float FROM cmj_basal WHERE lower(btrim(jogador)) = lower(btrim($1))) cmj, (SELECT basal::float FROM pcr_basal WHERE lower(btrim(jogador)) = lower(btrim($1))) pcr,
              (SELECT basal::float FROM forca_basal WHERE lower(btrim(jogador)) = lower(btrim($1))) forca`, [a.nome]) : Promise.resolve([]),
  ]);
  const d = disp.find((x) => x.atleta_id === id);
  const semanas = [0, 1, 2, 3].map((k) => {
    const ini = somarDias(inicioDaSemana(hoje), -7 * k), fim = somarDias(ini, 6);
    const s = gps.filter((g) => g.data >= ini && g.data <= fim && g.tipo !== "Goleiros");
    return { ini, sessoes: s.length, distancia: s.reduce((x, y) => x + y.distancia, 0), hsr: s.reduce((x, y) => x + y.hsr, 0), sprint: s.reduce((x, y) => x + y.sprint, 0) };
  });
  const b = basais[0];
  return (
    <>
      <PageHead titulo={a.nome} kicker={[a.posicao, a.equipe].filter(Boolean).join(" · ")}>
        {d && <span className={`disp disp-${d.situacao}`}>{SITUACOES[d.situacao]}{d.previsao_retorno ? `, retorno previsto ${data(d.previsao_retorno)}` : ""}</span>}
      </PageHead>
      <div className="card stack"><div className="card-head"><h2>Carga semanal (GPS)</h2></div>
        <div className="table-wrap"><table>
          <thead><tr><th>Semana</th><th className="num">Sessões</th><th className="num">Distância</th><th className="num">HSR &gt; 20 km/h</th><th className="num">Sprint &gt; 25 km/h</th></tr></thead>
          <tbody>{semanas.map((s) => <tr key={s.ini}><td>{data(s.ini)}</td><td className="num">{s.sessoes}</td><td className="num">{formatar(Math.round(s.distancia), "m")}</td><td className="num">{formatar(Math.round(s.hsr), "m")}</td><td className="num">{formatar(Math.round(s.sprint), "m")}</td></tr>)}</tbody>
        </table></div>
      </div>
      <div className="card stack"><div className="card-head"><h2>Sessões</h2></div>
        {!gps.length ? <p className="small muted">Sem GPS registrado.</p> : <div className="table-wrap"><table>
          <thead><tr><th>Data</th><th>Sessão</th><th className="num">Min</th>{METRICAS.map((m) => <th key={m.chave} className="num">{m.rotulo}</th>)}</tr></thead>
          <tbody>{gps.slice(0, 15).map((g) => <tr key={g.sessao_id}><td>{data(g.data)}</td><td><Link href={`/fisiologia/sessoes/${g.sessao_id}`}>{g.titulo}</Link></td><td className="num">{g.duracao_min ?? ""}</td>
            {METRICAS.map((m) => <td key={m.chave} className="num">{g[m.chave].toLocaleString("pt-BR", { maximumFractionDigits: 1 })}</td>)}</tr>)}</tbody>
        </table></div>}
      </div>
      <div className="grid grid-2">
        <div className="card stack"><div className="card-head"><h2>Bem-estar e PSE (28 dias)</h2></div>
          {!bem.length ? <p className="small muted">Sem respostas.</p> : <div className="table-wrap"><table>
            <thead><tr><th>Data</th><th>Bem-estar</th><th className="num">PSE</th><th className="num">Carga</th>{prof && <th>Dor</th>}</tr></thead>
            <tbody>{bem.map((x) => <tr key={x.data}><td>{data(x.data)}</td><td>{x.faixa ? <span className={`disp faixa-${x.faixa}`}>{FAIXAS[x.faixa]} {Math.round((x.nota ?? 0) * 100)}%</span> : ""}</td>
              <td className="num">{x.pse ?? ""}</td><td className="num">{x.carga ?? ""}</td>{prof && <td className="small">{x.dor ? `${x.dor}${x.dor_local ? `, ${x.dor_local}` : ""}` : ""}</td>}</tr>)}</tbody>
          </table></div>}
        </div>
        <div className="card stack"><div className="card-head"><h2>Maturação</h2>{mat[0] && <Link className="small" href={`/fisiologia/maturacao/${mat[0].id}`}>Relatório</Link>}</div>
          {!mat.length ? <p className="small muted">Sem avaliação.</p> : (
            <div className="kpis">
              <div><span className="small muted">Última avaliação</span><strong>{data(mat[0].data)}</strong></div>
              <div><span className="small muted">Distância do PVC</span><strong>{mat[0].offset_pvc > 0 ? "+" : ""}{mat[0].offset_pvc.toFixed(2)}</strong></div>
              <div><span className="small muted">Estado / timing</span><strong>{mat[0].estado} · {mat[0].timing}</strong></div>
            </div>
          )}
        </div>
      </div>
      {prof && (
        <div className="card stack"><div className="card-head"><h2>Recuperação pós-jogo</h2><span className="small muted">Basais: CMJ {b?.cmj ?? "-"} · força {b?.forca ?? "-"}{clinico ? ` · PCR ${b?.pcr ?? "-"}` : ""}</span></div>
          {!rec.length ? <p className="small muted">Sem registros de recuperação (lançados no departamento médico).</p> : <div className="table-wrap"><table>
            <thead><tr><th>Partida</th><th>Data</th><th>Recuperação</th><th>CMJ</th><th>Força</th>{clinico && <th>PCR</th>}</tr></thead>
            <tbody>{rec.map((r, i) => <tr key={i}><td>{r.partida}</td><td>{data(r.data_partida)}</td><td>{r.recuperacao ?? ""}</td><td>{r.cmj ?? ""}{r.cmj_valor ? ` (${r.cmj_valor})` : ""}</td>
              <td>{r.forca ?? ""}{r.forca_queda_pct != null ? ` (queda ${r.forca_queda_pct.toLocaleString("pt-BR", { maximumFractionDigits: 1 })})` : ""}</td>{clinico && <td>{r.pcr ?? ""}</td>}</tr>)}</tbody>
          </table></div>}
        </div>
      )}
    </>
  );
}
