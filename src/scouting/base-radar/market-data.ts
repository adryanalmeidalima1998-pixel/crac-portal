import "server-only";
import { connection } from "./data";

export async function clubMarket(season:number,uf:string,category:string){
  const pool=connection();
  if(!pool) return null;
  const {rows}=await pool.query<{id:number;clube:string;uf:string;atletas:number;minutos:number;estimados:number;categorias:number;subidas:number;competicoes:number}>(`
    with usage as (
      select cl.id,cl.name as clube,cl.state as uf,count(distinct s.player_id)::int as atletas,
        coalesce(sum(s.minutes),0)::int as minutos,sum(s.games_minutes_estimated)::int as estimados,
        count(distinct c.category_id)::int as categorias,count(distinct c.id)::int as competicoes
      from player_competition_stats s join competitions c on c.id=s.competition_id
      join categories cat on cat.id=c.category_id join clubs cl on cl.id=s.club_id
      where c.season=$1 and s.games>0 and ($2='' or cl.state=$2) and ($3='' or cat.name=$3)
      group by cl.id
    ), development as (
      select a.club_id,count(distinct a.player_id)::int as subidas from alerts a
      join competitions c on c.id=a.competition_id join categories cat on cat.id=c.category_id
      where c.season=$1 and a.kind='first_higher_category' and ($3='' or cat.name=$3) group by a.club_id
    ) select usage.*,coalesce(d.subidas,0) as subidas from usage left join development d on d.club_id=usage.id
    order by minutos desc,atletas desc,id`,[season,uf,category]);
  return rows;
}
