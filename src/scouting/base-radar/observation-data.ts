import "server-only";
import { asc, inArray, eq, and } from "drizzle-orm";
import { db, withTenant } from "@/scouting/db/client";
import { usuarios } from "@/scouting/db/schema";
import { connection } from "./data";

/** Quem pode assumir uma observação: usuários ativos com acesso de edição ao scouting. */
export function observationStaff(tenantId:string){
  return withTenant(db(), tenantId, tx=>tx.select({id:usuarios.id,name:usuarios.nome,role:usuarios.perfil}).from(usuarios)
    .where(and(eq(usuarios.ativo,true),inArray(usuarios.perfil,["admin","presidencia","executivo"]))).orderBy(asc(usuarios.nome)));
}

export async function evidenceOptions(playerId:string,selected?:string|null){
  const pool=connection();
  if(!pool) return [];
  const rows=await pool.query<{id:string; label:string}>(`
    select m.id::text as id, concat(to_char(m.match_date,'DD/MM/YYYY'),' · ',h.name,' × ',a.name) as label
    from v_player_match v join matches m on m.id=v.match_id
    join clubs h on h.id=m.home_club_id join clubs a on a.id=m.away_club_id
    where v.player_id=$1::bigint and v.played
    order by (m.id=$2::bigint) desc nulls last,m.match_date desc nulls last,m.id desc limit 25`,[playerId,selected??null]);
  return rows.rows;
}
export async function radarReason(playerId:string,signalId:string){
  const r=await connection()?.query<{motivo:string; jogo:string|null}>(`
    select explanation as motivo,(
      select pm.match_id::text from v_player_match pm
      where pm.player_id=r.player_id and pm.competition_id=r.competition_id and pm.played
      order by pm.match_date desc nulls last,pm.match_id desc limit 1
    ) as jogo from radar_entries r where r.id=$1::bigint and r.player_id=$2::bigint`,[signalId,playerId]);
  return r?.rows[0]??null;
}
