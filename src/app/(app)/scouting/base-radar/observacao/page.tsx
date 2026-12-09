import Link from "next/link";
import { hasRoyalWorkspace } from "@/scouting/royal-workspace";
import { notFound } from "next/navigation";
import { scoutContext, listWatch } from "@/scouting/queries";
import { ActionForm, SubmitButton } from "@/scouting/ds/form";
import { evidenceOptions, observationStaff } from "@/scouting/base-radar/observation-data";
import { saveObservation } from "@/scouting/base-radar/actions";
import { detailHref, href } from "@/scouting/base-radar/explorer";
import "../[section]/radar.css";
import "../workflow.css";

const stages={pra_ver:"Pra ver",observando:"Em observação",parecer_pronto:"Parecer pronto"} as const;
type Stage=keyof typeof stages;
export default async function ObservationPage({searchParams}:{searchParams:Promise<{editar?:string;busca?:string;responsavel?:string}>}){
  const ctx=await scoutContext();
  if(!hasRoyalWorkspace(ctx.tenant.slug)) notFound();
  const q=await searchParams;
  const [watch,staff]=await Promise.all([listWatch(ctx.tenant.id),observationStaff(ctx.tenant.id)]);
  const rows=watch.filter(r=>r.playerKey.startsWith("base-radar:"));
  const canEdit=["owner","admin","staff"].includes(ctx.role);
  const editing=canEdit?rows.find(r=>r.playerKey==="base-radar:"+q.editar):undefined;
  const evidence=editing&&q.editar?await evidenceOptions(q.editar,editing.observationMatchId):[];
  const members=new Map(staff.map(p=>[p.id,p.name]));
  const term=typeof q.busca==="string"?q.busca.trim().toLocaleLowerCase("pt-BR"):"";
  const filtered=rows.filter(r=>(!q.responsavel || r.observationOwner===q.responsavel)&&
    [r.name,r.team,r.observationReason].some(s=>s?.toLocaleLowerCase("pt-BR").includes(term)));
  return <div className="br-work br-workflow">
    <header><h1>Funil de observação</h1><p>Acompanhe o que falta observar, quem ficou responsável e quais atletas já têm parecer.</p></header>
    {editing&&<section className="br-panel">
      <div className="br-panelhead"><h2>Observação de {editing.name}</h2><Link href={href("observacao")}>Fechar</Link></div>
      <ActionForm action={saveObservation} className="br-observation-form">
        <input type="hidden" name="id" value={q.editar}/>
        <label>Etapa<select name="stage" defaultValue={editing.observationStage??"pra_ver"}>{Object.entries(stages).map(([k,label])=><option key={k} value={k}>{label}</option>)}</select></label>
        <label>Responsável<select name="owner" defaultValue={editing.observationOwner??""}><option value="">Sem responsável</option>{staff.map(u=><option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
        <label>Partida de referência<select name="match" defaultValue={editing.observationMatchId??""}><option value="">Sem partida</option>{evidence.map(m=><option key={m.id} value={m.id}>{m.label}</option>)}</select></label>
        <label>Motivo da observação<textarea name="reason" maxLength={1000} rows={3} defaultValue={editing.observationReason??""}/></label>
        <label>Próxima ação<textarea name="next" maxLength={500} rows={3} defaultValue={editing.observationNext??""} placeholder="Ex.: assistir ao jogo completo e conferir a recomposição"/></label>
        <div><SubmitButton>Salvar observação</SubmitButton></div>
      </ActionForm>
    </section>}
    <form className="br-filters" action={href("observacao")}>
      <label className="br-search">Atleta, clube ou motivo<input type="search" name="busca" defaultValue={q.busca} maxLength={100}/></label>
      <label>Responsável<select name="responsavel" defaultValue={q.responsavel??""}><option value="">Todos</option>{staff.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
      <button className="btn">Filtrar</button><Link href={href("observacao")}>Limpar</Link><Link href={href("radar")}>Explorar radar ›</Link>
    </form>
    <div className="br-pipeline">{(Object.keys(stages) as Stage[]).map(stage=>{
      const entries=filtered.filter(r=>(r.observationStage??"pra_ver")===stage);
      return <section className="br-pipeline-lane" key={stage}>
        <h2>{stages[stage]} <span>{entries.length}</span></h2>
        {entries.length===0&&<p className="small muted">Nenhum atleta nesta etapa.</p>}
        {entries.map(r=>{
          const id=r.playerKey.slice("base-radar:".length);
          return <article key={r.id}>
            <Link href={detailHref("atletas",id)}><strong>{r.name}</strong></Link><small>{r.team}</small>
            {r.observationReason&&<p>{r.observationReason}</p>}
            {r.observationNext&&<p><b>Próxima ação</b><br/>{r.observationNext}</p>}
            <small>{r.observationOwner?members.get(r.observationOwner)??"Responsável indisponível":"Sem responsável"}</small>
            <footer>{r.observationMatchId&&<Link href={detailHref("partidas",r.observationMatchId)}>Partida de referência</Link>}
              {canEdit&&<Link href={href("observacao",{editar:id})}>Editar observação</Link>}</footer>
          </article>;
        })}
      </section>;
    })}</div>
  </div>;
}
