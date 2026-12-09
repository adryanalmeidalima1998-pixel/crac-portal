import "server-only";
import { connection, type Row } from "./data";

async function query(sql:string,values:unknown[]) {
  const pool=connection();
  if(!pool) throw new Error("Base Radar database unavailable");
  return (await pool.query<Row>(sql,values)).rows;
}

async function optional(sql:string,values:unknown[]) {
  try {
    return await query(sql,values);
  } catch (error) {
    const code=(error as {code?:string}).code;
    if (code==="42501" || code==="42P01") return null;
    throw error;
  }
}

const matchColumns = `select m.id,m.match_date::text as data,c.id as cid,c.name as competicao,
  h.name as mandante,a.name as visitante,m.home_score as casa,m.away_score as fora,
  h.id as mandante_id,a.id as visitante_id`;
const matchJoins = `from matches m join competitions c on c.id=m.competition_id
  join clubs h on h.id=m.home_club_id join clubs a on a.id=m.away_club_id`;
const matchOrder = " order by m.match_date desc nulls last,m.id desc";
const scorer = `select p.id as atleta_id,p.full_name as atleta,sum(s.games)::int as jogos,sum(s.starts)::int as titular,
  sum(s.minutes)::int as minutos,sum(s.goals)::int as gols
  from player_competition_stats s join players p on p.id=s.player_id
  where %FILTER% group by p.id having sum(s.games)>0`;
const breakdown = `select c.id as cid,c.name as competicao,c.season as temporada,cat.name as categoria,
  cl.name as clube,cl.id as clube_id,s.games as jogos,s.starts as titular,s.minutes as minutos,
  s.goals as gols,s.yellows as amarelos,s.reds as vermelhos,s.games_minutes_estimated as estimados,
  s.games_minutes_unavailable as sem_minutos,s.last_match::text as ultimo_jogo
  from player_competition_stats s join competitions c on c.id=s.competition_id join categories cat on cat.id=c.category_id
  join clubs cl on cl.id=s.club_id`;

export async function matchDetail(id:string) {
  const [match]=await query(matchColumns+`,m.venue as local,m.round as rodada,m.phase as fase,m.minutes_basis as qualidade,
    m.kickoff::text as hora,m.document_id `+matchJoins+" where m.id=$1::bigint",[id]);
  if(!match) return null;
  const [lineups, events, documents] = await Promise.all([
    optional(`select l.club_id as clube_id,l.shirt_number as numero,l.player_id as atleta_id,
      coalesce(p.full_name,p.display_name,l.raw_name) as atleta,
      case when l.starter then 'Titular' when l.minute_in is not null then 'Entrou' else 'Reserva' end as situacao,
      l.minutes_played as minutos,l.minutes_quality as qualidade
      from lineups l join players p on p.id=l.player_id where l.match_id=$1::bigint and l.present
      order by l.club_id,l.starter desc,l.shirt_number nulls last,l.id`,[id]),
    optional(`select e.id,e.kind as evento,e.minute as minuto,e.half as tempo,p.full_name as atleta,p.id as atleta_id,cl.name as clube
      from match_events e left join players p on p.id=e.player_id left join clubs cl on cl.id=e.club_id
      where e.match_id=$1::bigint order by e.half nulls last,e.minute_abs nulls last,e.id`,[id]),
    optional("select url from documents where id=$1::bigint",[match.document_id]),
  ]);
  return {match,lineups,events,documents};
}

export async function athleteDetail(id:string,page:number) {
  const [player]=await query("select id,full_name as nome,display_name as apelido,merged_into from players where id=$1::bigint",[id]);
  if(!player) return null;
  const [seasons,history]=await Promise.all([
    query(breakdown+" where s.player_id=$1::bigint order by s.last_match desc nulls last,c.season desc,c.id,cl.id",[id]),
    optional(matchColumns+`,pm.minutes_played as minutos,pm.minutes_quality as qualidade,pm.club_id as clube_id,
      pm.goals as gols,pm.yellows as amarelos,pm.reds as vermelhos,case when pm.starter then 'Titular' else 'Entrou' end as situacao
      `+matchJoins+" join v_player_match pm on pm.match_id=m.id where pm.player_id=$1::bigint and pm.played"+
      matchOrder+" limit 25 offset $2",[id,(page-1)*24]),
  ]);
  return {player,seasons,history};
}

export async function competitionDetail(id:string) {
  const [competition]=await query(`select c.name as nome,c.season as temporada,cat.name as categoria,f.name as federacao,f.state as uf
    from competitions c join categories cat on cat.id=c.category_id join federations f on f.id=c.federation_id where c.id=$1::int`,[id]);
  if(!competition) return null;
  const [summary,clubs,scorers,minutes,matches]=await Promise.all([
    query(`select count(*)::int as jogos,count(home_score+away_score)::int as placares,sum(home_score+away_score)::int as gols,max(match_date)::text as ultimo_jogo,
      count(*) filter (where home_score>away_score)::int as vitorias_mandante,
      count(*) filter (where home_score=away_score)::int as empates,
      count(*) filter (where home_score<away_score)::int as vitorias_visitante
      from matches where competition_id=$1::int`,[id]),
    query(`select cl.id as clube_id,cl.name as clube,cl.state as uf,count(*)::int as jogos,
      count(*) filter(where goals>against)::int as vitorias,count(*) filter(where goals=against)::int as empates,
      count(*) filter(where goals<against)::int as derrotas,sum(goals)::int as gols,sum(against)::int as sofridos
      from (select home_club_id as cid,home_score as goals,away_score as against from matches where competition_id=$1::int
      union all select away_club_id,away_score,home_score from matches where competition_id=$1::int) results
      join clubs cl on cl.id=results.cid group by cl.id order by cl.name`,[id]),
    query(scorer.replace("%FILTER%","s.competition_id=$1::int")+" order by gols desc,minutos desc nulls last,atleta_id limit 12",[id]),
    query(scorer.replace("%FILTER%","s.competition_id=$1::int")+" order by minutos desc nulls last,atleta_id limit 12",[id]),
    query(matchColumns+" "+matchJoins+" where m.competition_id=$1::int"+matchOrder+" limit 8",[id]),
  ]);
  return {competition,summary:summary[0],clubs,scorers:scorers.filter(r=>Number(r.gols)>0),minutes,matches};
}

export async function clubDetail(id:string) {
  const [club]=await query("select name as nome,state as uf from clubs where id=$1::int",[id]);
  if(!club) return null;
  const [counts, competitions, players, matches]=await Promise.all([
    query(`select count(distinct player_id)::int as atletas from player_competition_stats where club_id=$1::int and games>0`,[id]),
    query(`select c.id as cid,c.name as competicao,c.season as temporada,cat.name as categoria,count(*)::int as jogos
      from matches m join competitions c on c.id=m.competition_id join categories cat on cat.id=c.category_id
      where $1::int in (m.home_club_id,m.away_club_id) group by c.id,cat.name order by c.season desc,c.name,c.id`,[id]),
    query(scorer.replace("%FILTER%","s.club_id=$1::int")+" order by minutos desc nulls last,atleta_id limit 12",[id]),
    query(matchColumns+" "+matchJoins+" where $1::int in (m.home_club_id,m.away_club_id)"+matchOrder+" limit 8",[id]),
  ]);
  return {club,counts:counts[0],competitions,players,matches};
}
