import { Acervo } from "@/components/acervo";
import { AtletaLink } from "@/components/atleta-link";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead, Vazio } from "@/components/ui";
import { MaturacaoForm } from "@/components/fisiologia-forms";
import { data } from "@/lib/format";
import { hojeBR } from "@/lib/periodo";
import { query } from "@/server/db";
import { exigirArea } from "@/server/auth";
import { atletasFis, podeFis } from "@/server/fisiologia/comum";
import { ultimasAvaliacoes } from "@/server/fisiologia/maturacao";

export const metadata = { title: "Maturação (PVC)" };

/** Maturação somática das categorias de base: última avaliação de cada atleta e nova avaliação com o cálculo na hora. */
export default async function Maturacao() {
  const u = await exigirArea("fisiologia");
  if (!podeFis(u, "fisiologia")) notFound();
  const avaliar = podeFis(u, "maturacao");
  const v = await atletasFis(u);
  const [lista, atletas] = await Promise.all([
    ultimasAvaliacoes(u),
    avaliar ? query<{ id: number; nome: string; nascimento: string | null; equipe: string | null }>(
      `SELECT s.id, s.nome, s.data_nascimento::text nascimento, e.nome equipe FROM squad s LEFT JOIN fut_vinculos vv ON vv.atleta_id = s.id AND vv.fim IS NULL
       LEFT JOIN fut_equipes e ON e.id = vv.equipe_id WHERE COALESCE(s.ativo, true) ${v ? "AND s.id = ANY($1::int[])" : ""}
       ORDER BY (e.tipo = 'base') DESC NULLS LAST, e.ordem, s.nome`, v ? [v] : []) : Promise.resolve([]),
  ]);
  return (
    <>
      <PageHead titulo="Maturação (PVC)" kicker="Mirwald 2002: distância e idade do pico de velocidade de crescimento" />
      {avaliar && <div className="card stack"><div className="card-head"><h2>Nova avaliação</h2></div><MaturacaoForm atletas={atletas} hoje={hojeBR().iso} /></div>}
      {!lista.length ? <Vazio titulo="Nenhuma avaliação">As avaliações das categorias de base aparecem aqui.</Vazio> : (
        <div className="card"><div className="table-wrap"><Acervo><table>
          <thead><tr><th>Atleta</th><th>Equipe</th><th>Data</th><th className="num">Idade</th><th className="num">Estatura</th><th className="num">Dist. PVC</th><th className="num">Idade PVC</th><th>Estado</th><th>Timing</th></tr></thead>
          <tbody>{lista.map((a) => (
            <tr key={a.id}>
              <td><AtletaLink id={a.atleta_id}>{a.nome}</AtletaLink></td><td className="small">{a.equipe ?? ""}</td><td><Link href={`/fisiologia/maturacao/${a.id}`}>{data(a.data)}</Link></td>
              <td className="num">{a.idade_decimal.toFixed(1)}</td><td className="num">{a.estatura} cm</td><td className="num">{a.offset_pvc > 0 ? "+" : ""}{a.offset_pvc.toFixed(2)}</td>
              <td className="num">{a.idade_pvc.toFixed(2)}</td><td>{a.estado}</td><td>{a.timing}</td>
            </tr>
          ))}</tbody>
        </table></Acervo></div></div>
      )}
    </>
  );
}
