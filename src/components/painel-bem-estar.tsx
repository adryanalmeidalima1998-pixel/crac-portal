import Link from "next/link";
import { Activity, Users, ClipboardCheck, AlertTriangle, HeartPulse, Timer, Dumbbell } from "lucide-react";
import { resumoBemEstar } from "@/lib/fisiologia/painel-bem-estar";
import styles from "./painel-bem-estar.module.css";
type Resumo=ReturnType<typeof resumoBemEstar>;
const valor=(v:number|null,casas=1)=>v===null?"—":v.toLocaleString("pt-BR",{maximumFractionDigits:casas});
export function PainelBemEstar({r,href,detalhe,hoje,filtro}:{r:Resumo;href:string;detalhe:boolean;hoje:boolean;filtro:string}){
 const metric=(label:string,val:string|number,foot:string,tone="navy",I=Activity,to?:string)=>{
  const content=<><div className={styles.metricHead}><span className={styles.icon}><I size={17}/></span><span>{label}</span></div><strong className={styles[tone]}>{val}</strong><small>{foot}</small></>;
  return to?<Link key={label} className={styles.metric} href={href+"&status="+to}>{content}</Link>:<div key={label} className={styles.metric}>{content}</div>;
 };
 return <section className={styles.painel}>
  <div className={styles.header}><div><h2>Monitoramento diário</h2><p>Pré-atividade, prontidão e resposta à carga · somente registros da data selecionada.</p></div><span className={styles.pill}>{r.pre||r.pos?"Dados registrados":"Aguardando respostas"}</span></div>
  <div className={styles.metrics}>
   {metric("Pré-atividade",r.pre,"Atletas com resposta", "navy",ClipboardCheck,"respondidos")}
   {metric("Sem resposta pré",r.semResposta??"—",hoje?"Atletas elegíveis do elenco":"Cobertura histórica não disponível", "amber",Users,hoje?"sem-pre":undefined)}
   {metric("Prontidão média",r.nota===null?"—":Math.round(r.nota*100)+"%",r.notas+" respostas válidas","navy",Activity)}
   {metric("Aptos",r.notas?r.aptos:"—","Faixa de prontidão","green",HeartPulse,"apto")}
   {metric("Atenção",r.notas?r.atencao:"—","Acompanhar antes da atividade","amber",AlertTriangle,"atencao")}
   {metric("Críticos",r.notas?r.criticos:"—","Requer avaliação da equipe","red",AlertTriangle,"critico")}
  </div>
  <div className={styles.blocks}>
   <div className={styles.block}><h3>Distribuição da prontidão</h3>{r.notas?<><div className={styles.bar} aria-label="Distribuição das respostas válidas"><i style={{width:(100*r.aptos/r.notas)+"%",background:"#15835b"}}/><i style={{width:(100*r.atencao/r.notas)+"%",background:"#d19a27"}}/><i style={{width:(100*r.criticos/r.notas)+"%",background:"#c63f47"}}/></div><div className={styles.legend}><span><i style={{background:"#15835b"}}/> Apto {r.aptos}</span><span><i style={{background:"#d19a27"}}/> Atenção {r.atencao}</span><span><i style={{background:"#c63f47"}}/> Crítico {r.criticos}</span></div></>:<p className={styles.empty}>Sem prontidão válida para a data.</p>}
    {r.elegiveis!==null&&<><div className={styles.coverage}><span>Cobertura do pré (elegíveis)</span><b>{r.respondidos}/{r.elegiveis}</b></div><div className={styles.bar}><i style={{width:(r.elegiveis?Math.round(100*(r.respondidos??0)/r.elegiveis):0)+"%",background:"#087da8"}}/></div></>}
    <p className={styles.muted}>{r.incompletos} resposta(s) pré sem classificação. Ausência de dado não significa aptidão.</p>
   </div>
   <div className={styles.block}><h3>Pós-atividade e carga interna</h3><div className={styles.post}>{metric("Pós registrados",r.pos,"Respostas pós", "navy",ClipboardCheck,"pos")}{metric("PSE média",valor(r.pse),r.dadosPse+" registros /10","navy",Activity)}{metric("Tempo médio",r.duracao===null?"—":valor(r.duracao,0)+" min",r.dadosDuracao+" registros","navy",Timer)}{metric("Carga média",r.cargaMedia===null?"—":valor(r.cargaMedia,0)+" UA",r.dadosCarga+" válidos","navy",Dumbbell)}{metric("Carga total",r.cargaTotal===null?"—":valor(r.cargaTotal,0)+" UA","Soma dos registros válidos","navy",Dumbbell)}</div></div>
  </div>
  {detalhe&&<div className={styles.block}><h3>Indicadores do formulário CRAC</h3><p className={styles.muted}>Médias por domínio (escala de 1 a 5), sem substituir a avaliação individual.</p><div className={styles.dominios}>{r.dominio?.map(x=><div key={x.label} className={styles.domain}><div><span>{x.label}</span><b>{valor(x.valor)}/5</b></div><div className={styles.bar}><i style={{width:(x.valor??0)*20+"%",background:"#087da8"}}/></div><small>{x.n} respostas válidas</small></div>)}{metric("Cor da urina",r.urina===null?"—":valor(r.urina)+"/8","Média das respostas válidas","navy",Activity)}{metric("Dor localizada",r.dor??"—","Atletas que relataram dor","amber",AlertTriangle)}</div>{r.legado?.some(x=>x.valor!==null)&&<><h3>Indicadores do formulário anterior</h3><div className={styles.dominios}>{r.legado.map(x=>metric(x.label,x.valor===null?"—":valor(x.valor)+x.unidade,"Média dos registros anteriores"))}</div></>}</div>}
  <div className={styles.filters}>{[["todos","Todos"],["respondidos","Responderam pré"],...(hoje?[["sem-pre","Sem pré"]]:[]),["apto","Aptos"],["atencao","Atenção"],["critico","Críticos"],["pos","Responderam pós"]].map(([id,label])=><Link key={id} className={`${styles.filter} ${filtro===id?styles.active:""}`} href={href+"&status="+id} aria-current={filtro===id?"true":undefined}>{label}</Link>)}</div>
 </section>;
}
