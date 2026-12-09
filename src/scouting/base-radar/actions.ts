"use server";
import { and,eq,sql } from "drizzle-orm";
import { hasRoyalWorkspace } from "@/scouting/royal-workspace";
import type { FormState } from "@/scouting/ds/form";
import { observationStaff, evidenceOptions, radarReason } from "./observation-data";
import { revalidatePath } from "next/cache";
import { notFound } from "next/navigation";
import { db,withTenant } from "@/scouting/db/client";
import { scoutWatch } from "@/scouting/db/schema";
import { scoutContext } from "../queries";
import { profiles } from "./data";

export async function follow(form:FormData) {
  const ctx=await scoutContext("write");
  if(!hasRoyalWorkspace(ctx.tenant.slug)) notFound();
  const id=String(form.get("id"));
  if(!/^[1-9]\d{0,17}$/.test(id)) return;
  const athlete=(await profiles([id]))?.[0];
  if(!athlete) return;
  await withTenant(db(),ctx.tenant.id, tx=>tx.insert(scoutWatch).values({
    tenantId:ctx.tenant.id,playerKey:"base-radar:"+id,name:athlete.nome,team:athlete.clube,list:"monitorar",createdBy:ctx.session.user.id,
  }).onConflictDoNothing());
  revalidatePath("/scouting/base-radar/atletas/"+id);
  revalidatePath("/scouting/base-radar/watchlist");
  revalidatePath("/scouting/base-radar/observacao");
  revalidatePath("/scouting/carteira");
}

export async function saveObservation(_previous:FormState,form:FormData):Promise<FormState>{
  const ctx=await scoutContext("write");
  if(!hasRoyalWorkspace(ctx.tenant.slug)) notFound();
  const id=String(form.get("id")??"");
  if(!/^[1-9]\d{0,17}$/.test(id)) return {error:"Atleta inválido."};
  const stage=form.get("stage");
  if(stage!=="pra_ver" && stage!=="observando" && stage!=="parecer_pronto") return {error:"Escolha uma etapa válida."};
  const reason=String(form.get("reason")??"").trim();
  const next=String(form.get("next")??"").trim();
  const owner=String(form.get("owner")??"");
  const match=String(form.get("match")??"");
  if(reason.length>1000||next.length>500) return {error:"Reduza o texto do motivo ou da próxima ação."};
  if(owner && !(await observationStaff(ctx.tenant.id)).some(u=>u.id===owner&&["owner","admin","staff"].includes(u.role))) return {error:"Escolha um responsável da equipe."};
  if(match && (!/^[1-9]\d{0,17}$/.test(match)||!(await evidenceOptions(id,match)).some(m=>m.id===match))) return {error:"Escolha uma partida do atleta."};
  const [updated]=await withTenant(db(),ctx.tenant.id,tx=>tx.update(scoutWatch).set({
    observationStage:stage,observationReason:reason||null,observationNext:next||null,
    observationOwner:owner||null,observationMatchId:match||null,updatedAt:new Date(),
  }).where(and(eq(scoutWatch.tenantId,ctx.tenant.id),eq(scoutWatch.playerKey,"base-radar:"+id))).returning({id:scoutWatch.id}));
  if(!updated) return {error:"Acompanhe o atleta antes de editar a observação."};
  revalidatePath("/scouting/base-radar/observacao");
  return {redirectTo:"/scouting/base-radar/observacao"};
}

export async function followSignal(_previous:FormState,form:FormData):Promise<FormState>{
  const ctx=await scoutContext("write");
  if(!hasRoyalWorkspace(ctx.tenant.slug)) notFound();
  const id=String(form.get("id")??""),signal=String(form.get("signal")??"");
  if(![id,signal].every(value=>/^[1-9]\d{0,17}$/.test(value))) return {error:"Sinal inválido."};
  const [rows,evidence]=await Promise.all([profiles([id]),radarReason(id,signal)]);
  const athlete=rows?.[0];
  if(!athlete||!evidence) return {error:"Sinal indisponível para este atleta."};
  await withTenant(db(),ctx.tenant.id,tx=>tx.insert(scoutWatch).values({
    tenantId:ctx.tenant.id,playerKey:"base-radar:"+id,name:athlete.nome,team:athlete.clube,list:"monitorar",
    createdBy:ctx.session.user.id,observationStage:"pra_ver",observationReason:evidence.motivo.slice(0,1000),observationMatchId:evidence.jogo,
  }).onConflictDoUpdate({
    target:[scoutWatch.tenantId,scoutWatch.playerKey],
    set:{observationReason:sql`coalesce(${scoutWatch.observationReason},excluded.observation_reason)`,
      observationMatchId:sql`coalesce(${scoutWatch.observationMatchId},excluded.observation_match_id)`},
  }));
  revalidatePath("/scouting/base-radar/observacao");
  revalidatePath("/scouting/base-radar/watchlist");
  revalidatePath("/scouting/base-radar/atletas/"+id);
  revalidatePath("/scouting/carteira");
  return {redirectTo:"/scouting/base-radar/observacao?editar="+id};
}
