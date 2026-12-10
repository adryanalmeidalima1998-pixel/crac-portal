import "server-only";
import { Pool } from "pg";
import { supabaseRootCA } from "./supabase-root-ca";

let pool: Pool | undefined;
export function connection() {
  const connectionString = process.env.BASE_RADAR_DATABASE_URL;
  if (!connectionString) return null;
  if (pool) return pool;
  const url = new URL(connectionString);
  const supabase = url.hostname.endsWith(".pooler.supabase.com") || url.hostname.endsWith(".supabase.co");
  if (supabase) {
    // pg treats SSL query parameters as overrides for the explicit TLS options.
    for (const key of ["sslmode", "sslrootcert", "sslcert", "sslkey", "ssl"]) url.searchParams.delete(key);
  }
  pool = new Pool({
    connectionString: url.toString(),
    ...(supabase ? { ssl: { ca: supabaseRootCA, rejectUnauthorized: true } } : {}),
    max: 2, connectionTimeoutMillis: 8000, statement_timeout: 12000,
  });
  return pool;
}
export async function competitions() {
  const pool = connection();
  if (!pool) return null;
  const result = await pool.query<{id:number; name:string; season:number; state:string|null; category:string; games:number}>(`
    select c.id, c.name, c.season, f.state, cat.name as category, count(m.id)::int as games
    from competitions c join federations f on f.id=c.federation_id
    join categories cat on cat.id=c.category_id left join matches m on m.competition_id=c.id
    group by c.id, f.state, cat.name order by c.season desc, c.name, c.id
  `);
  return result.rows;
}


export type Filters = { de?:string; ate?:string; prioridade?:string; clube_id?:string; busca?:string; uf?:string; categoria?:string; temporada?:string; competicao?:string; tipo?:string; ordem?:string; minimo?:string };
export type Row = Record<string,string|number|null>;
const stats = `from player_competition_stats s join players p on p.id=s.player_id
  join clubs cl on cl.id=s.club_id join competitions c on c.id=s.competition_id`;
const notices = `select a.id,a.player_id as atleta_id,a.competition_id as cid,a.kind as tipo,
  a.title as titulo,a.body as contexto,a.event_date::text as data,a.created_at::date::text as registrado,
  a.priority as prioridade,p.full_name as atleta,c.name as competicao,cl.name as clube,cat.name as categoria
  from alerts a join players p on p.id=a.player_id left join competitions c on c.id=a.competition_id
  left join clubs cl on cl.id=a.club_id left join categories cat on cat.id=a.category_id where a.player_id is not null`;
const listings = {
  atletas: {
    sql: `select p.id as atleta_id, p.full_name as atleta, cl.name as clube, c.id as cid, c.name as competicao, c.season as temporada,
      s.games as jogos,s.starts as titular,s.minutes as minutos,s.goals as gols,cl.id as clube_id ${stats}`,
    search: ["atleta","clube"], order: "minutos desc nulls last, jogos desc, atleta_id,cid,clube_id"
  },
  clubes: {sql:"select id,name as clube,state as uf from clubs",search:["clube"],order:"clube,id"},
  partidas: {
    sql: `select m.id,m.match_date::text as data,c.id as cid,c.name as competicao,
      h.name as mandante,a.name as visitante,m.home_score as casa,m.away_score as fora,h.id as mandante_id,a.id as visitante_id
      from matches m join competitions c on c.id=m.competition_id join clubs h on h.id=m.home_club_id join clubs a on a.id=m.away_club_id`,
    search:["mandante","visitante","competicao"],order:"data desc nulls last,id desc"
  },
  radar: {
    sql: `select r.id,p.id as atleta_id,p.full_name as atleta,c.id as cid,c.name as competicao,r.radar as tipo,
      r.score as pontos,r.explanation as contexto,coalesce((r.components->>'relevancia')::numeric,r.score) as relevancia
      from radar_entries r join players p on p.id=r.player_id join competitions c on c.id=r.competition_id`,
    search:["atleta","competicao"],order:"relevancia desc,pontos desc,id"
  },
  movimentacoes: {sql:notices+" and a.kind in ('first_higher_category','club_change')",search:["atleta","clube","titulo","contexto"],order:"data desc nulls last,id desc"},
  alertas: {sql:notices,search:["atleta","clube","titulo","contexto"],order:"data desc nulls last,id desc"},
  rankings: {
    sql:`select dense_rank() over(partition by c.id order by sum(s.goals) desc) as colocacao,
      c.id as cid,c.name as competicao,c.season as temporada,p.id as atleta_id,p.full_name as atleta,
      sum(s.goals) as gols,sum(s.minutes) as minutos ${stats} group by c.id,p.id having sum(s.goals)>0`,
    search:["atleta","competicao"],order:"temporada desc,competicao,cid,colocacao,atleta_id"
  },
};
export type Area = keyof typeof listings;
export const pageSize = 24;

export async function browse(area:Area,page:number,q:Filters={},competitionIds?:number[]) {
  const pool=connection();
  if (!pool) return null;
  const spec=listings[area];
  const conditions:string[]=[];
  const values:unknown[]=[];
  function param(value:unknown) { values.push(value); return "$"+values.length; }
  if(q.busca?.trim()) {
    const search=param("%"+q.busca.trim().slice(0,100)+"%");
    conditions.push("("+spec.search.map(column=>column+" ilike "+search).join(" or ")+")");
  }
  if(area==="clubes" && q.uf) conditions.push("uf="+param(q.uf));
  if(area!=="clubes" && competitionIds) conditions.push("cid=any("+param(competitionIds)+"::int[])");
  if(["radar","alertas","movimentacoes"].includes(area) && q.tipo) conditions.push("tipo="+param(q.tipo));
  if(area==="atletas" && /^\d{1,5}$/.test(q.minimo??"")) conditions.push("minutos>="+param(Number(q.minimo)));
  if(area==="atletas" && /^\d{1,9}$/.test(q.clube_id??"")) conditions.push("clube_id="+param(Number(q.clube_id)));
  if(area==="alertas" || area==="movimentacoes") {
    if(q.prioridade && area==="alertas") conditions.push("prioridade="+param(q.prioridade));
    for(const [value,op] of [[q.de,">="],[q.ate,"<="]]) {
      if(value && /^\d{4}-\d{2}-\d{2}$/.test(value)) conditions.push("data "+op+" "+param(value));
    }
  }
  if(area==="partidas" && /^\d{1,9}$/.test(q.clube_id??"")) {
    const club=param(Number(q.clube_id));
    conditions.push("("+club+"=mandante_id or "+club+"=visitante_id)");
  }
  const order=area==="atletas"&&q.ordem==="gols"?"gols desc nulls last,"+spec.order:spec.order;
  const where=conditions.length?" where "+conditions.join(" and "):"";
  const totals=area==="alertas" || area==="movimentacoes" ? ",count(*) over()::int as total" : "";
  const result=await pool.query<Row>("select *"+totals+" from ("+spec.sql+") dataset"+where+" order by "+order+" limit "+(pageSize+1)+" offset "+param((page-1)*pageSize),values);
  if(area==="clubes" && result.rows.length) {
    const counts=await pool.query<{club_id:number; athletes:number; tournaments:number}>(`
      select club_id,count(distinct player_id)::int as athletes,count(distinct competition_id)::int as tournaments
      from player_competition_stats where club_id=any($1::int[]) group by club_id`,[result.rows.map(r=>r.id)]);
    const byClub=new Map(counts.rows.map(row=>[String(row.club_id),row]));
    for(const row of result.rows) {
      const counts=byClub.get(String(row.id));
      row.atletas=counts?.athletes??0;
      row.competicoes=counts?.tournaments??0;
    }
  }
  return {rows:result.rows.slice(0,pageSize),more:result.rows.length>pageSize};
}
export async function profiles(ids: string[]) {
  const pool = connection();
  if(!pool) return null;
  return (await pool.query<{atleta_id:string;nome:string;clube:string;competicao:string;temporada:number;jogos:number;minutos:number|null;gols:number}>(
    `select p.id as atleta_id,p.full_name as nome,cl.name as clube,c.name as competicao,c.season as temporada,s.games as jogos,s.minutes as minutos,s.goals as gols
     from player_competition_stats s join players p on p.id=s.player_id join clubs cl on cl.id=s.club_id join competitions c on c.id=s.competition_id
     where p.id=any($1::bigint[]) order by p.full_name,s.last_match desc nulls last,c.id,cl.id`,[ids])).rows;
}
