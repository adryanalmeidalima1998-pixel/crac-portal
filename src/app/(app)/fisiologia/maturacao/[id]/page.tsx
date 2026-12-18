import { Acervo } from "@/components/acervo";
import { AtletaLink } from "@/components/atleta-link";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead } from "@/components/ui";
import { data } from "@/lib/format";
import { alertas, leituraTiming, validacoes } from "@/lib/fisiologia/maturacao";
import { exigirArea } from "@/server/auth";
import { ErroFis, podeFis } from "@/server/fisiologia/comum";
import { avaliacoesDoAtleta, obterAvaliacao } from "@/server/fisiologia/maturacao";

export const metadata = { title: "Relatório de maturação" };

/** Relatório da avaliação (para imprimir ou salvar em PDF pelo navegador), com o histórico do atleta. */
export default async function Relatorio({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string }> }) {
  const u = await exigirArea("fisiologia");
  if (!podeFis(u, "fisiologia")) notFound();
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const a = await obterAvaliacao(u, id).catch((e) => { if (e instanceof ErroFis) notFound(); throw e; });
  const hist = await avaliacoesDoAtleta(u, a.atleta_id);
  const avisos = [...validacoes({ estatura: a.estatura, peso: a.peso, alturaSentado: a.altura_sentado, comprimentoPernas: a.comprimento_pernas, dpvc: a.offset_pvc }),
    ...alertas(a.sexo, a.idade_decimal, a.offset_pvc, a.idade_pvc)];
  return (
    <>
      <PageHead titulo={`Maturação: ${a.nome}`} kicker={`${a.equipe ?? ""} · avaliação de ${data(a.data)}`}>
        <AtletaLink id={a.atleta_id} className="btn btn-ghost">Ficha do atleta</AtletaLink>
        <Link className="btn btn-ghost" href="/fisiologia/maturacao">Voltar</Link>
      </PageHead>
      {sp.ok && <p className="alert alert-success">Avaliação salva.</p>}
      <div className="card stack">
        <div className="kpis">
          <div><span className="small muted">Idade na avaliação</span><strong>{a.idade_decimal.toFixed(2)} anos</strong></div>
          <div><span className="small muted">Estatura / massa</span><strong>{a.estatura} cm / {a.peso} kg</strong></div>
          <div><span className="small muted">Altura sentado / pernas</span><strong>{a.altura_sentado} / {a.comprimento_pernas} cm</strong></div>
          <div><span className="small muted">Distância do PVC</span><strong>{a.offset_pvc > 0 ? "+" : ""}{a.offset_pvc.toFixed(2)} anos</strong></div>
          <div><span className="small muted">Idade estimada no PVC</span><strong>{a.idade_pvc.toFixed(2)} anos</strong></div>
          <div><span className="small muted">Estado / timing</span><strong>{a.estado} · {a.timing}</strong></div>
        </div>
        <p>{leituraTiming(a.timing)}</p>
        {avisos.map((t) => <p key={t} className="small alert alert-info">{t}</p>)}
        {a.observacoes && <p className="small"><strong>Observações:</strong> {a.observacoes}</p>}
        <p className="small muted">Responsável: {a.responsavel ?? ""}. Banco de {a.banco} cm; sentado do chão até a cabeça {a.sentado_chao} cm. Equação de Mirwald et al. (2002), sexo {a.sexo.toLowerCase()}.</p>
      </div>
      {hist.length > 1 && (
        <div className="card"><div className="card-head"><h2>Evolução</h2></div><div className="table-wrap"><Acervo><table>
          <thead><tr><th>Data</th><th className="num">Idade</th><th className="num">Estatura</th><th className="num">Massa</th><th className="num">Dist. PVC</th><th>Estado</th></tr></thead>
          <tbody>{hist.map((h) => <tr key={h.id}><td><Link href={`/fisiologia/maturacao/${h.id}`}>{data(h.data)}</Link></td><td className="num">{h.idade_decimal.toFixed(2)}</td><td className="num">{h.estatura}</td><td className="num">{h.peso}</td><td className="num">{h.offset_pvc.toFixed(2)}</td><td>{h.estado}</td></tr>)}</tbody>
        </table></Acervo></div></div>
      )}
    </>
  );
}
