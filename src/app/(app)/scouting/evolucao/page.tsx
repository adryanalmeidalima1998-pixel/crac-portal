import { Acervo } from "@/components/acervo";
import Link from "next/link";
import { appearances, getPlayer, scoutContext, searchPlayers } from "@/scouting/queries";
import { Empty, PageHead, ScoreBadge } from "@/scouting/ui";

export default async function EvolucaoPage({ searchParams }: {
  searchParams: Promise<{ q?: string; atleta?: string }>;
}) {
  const ctx = await scoutContext();
  const { q, atleta } = await searchParams;
  const query = typeof q === "string" ? q.trim().slice(0, 100) : "";
  const player = typeof atleta === "string" ? await getPlayer(ctx.tenant.id, atleta) : null;
  const history = player ? await appearances(ctx.tenant.id, player.playerKey) : [];
  const { rows } = query ? await searchPlayers(ctx.tenant.id, { q: query }, 60) : { rows: [] };
  const matches = [...new Map(rows.map((p) => [p.playerKey, p])).values()];
  return (
    <>
      <PageHead eyebrow="Inteligência de ligas" title="Evolução por temporada" sub="Acompanhe minutos, partidas, clube e nota de perfil de um atleta nas temporadas carregadas. A nota usa como referência cada competição e posição." />
      <form method="get" action="/scouting/evolucao" className="sc-filters">
        <label>Nome ou clube<input name="q" defaultValue={query} required maxLength={100} /></label>
        <button className="btn" type="submit">Buscar atletas</button>
      </form>
      {player ? (
        <section className="card table-wrap">
          <h2><Link href={`/scouting/atleta/${player.id}`}>{player.name}</Link></h2>
          <Acervo matriz><table>
            <thead><tr><th>Temporada</th><th>Competição</th><th>Clube</th><th>Posição</th><th className="num">Partidas</th><th className="num">Minutos</th><th className="num">Nota</th><th /></tr></thead>
            <tbody>{history.map((row) => (
              <tr key={row.id}>
                <td>{row.season}</td><td>{row.league}</td><td>{row.team}</td><td>{row.positions || "–"}</td>
                <td className="num">{row.matches}</td><td className="num">{row.minutes}</td>
                <td className="num"><ScoreBadge value={row.score} /></td>
                <td><Link href={`/scouting/atleta/${row.id}`}>Ver ficha</Link></td>
              </tr>
            ))}</tbody>
          </table></Acervo>
        </section>
      ) : (
        matches.length > 0 ? (
          <section className="card">
            <h2>Selecione um atleta</h2>
            <ul className="sc-list">{matches.map((p) => (
              <li key={p.id}><Link href={`/scouting/evolucao?atleta=${p.id}&q=${encodeURIComponent(query)}`}><b>{p.name}</b><small>{p.team} · {p.league} · {p.season}</small></Link></li>
            ))}</ul>
          </section>
        ) : <Empty title={query ? "Nenhum atleta encontrado" : "Busque um atleta para ver o histórico"}>O histórico é montado a partir das competições e temporadas importadas.</Empty>
      )}
    </>
  );
}
