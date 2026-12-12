import Link from "next/link";
import { CalendarDays, ChevronRight, ClipboardCheck } from "lucide-react";
import { DEPARTAMENTOS, proximosJogosOperacionais, resumoOperacao, setoresOperacao } from "@/lib/operacao-jogos";
import { data } from "@/lib/format";
import type { listarOperacoes } from "@/server/operacao-jogos";
import styles from "./inicio.module.css";

type Operacoes = Awaited<ReturnType<typeof listarOperacoes>>;
const adversario = (j: Operacoes["jogos"][number]) => j.mando === "fora" ? `${j.adversario} × CRAC` : `CRAC × ${j.adversario}`;

export function PainelOperacaoExecutivo({ operacoes, hoje }: { operacoes: Operacoes | null; hoje: string }) {
  const jogos = proximosJogosOperacionais(operacoes?.jogos ?? [], hoje);
  const [proximo, ...seguintes] = jogos;
  const resumo = proximo ? resumoOperacao(proximo.tarefas) : null;
  return <section className={styles.painel} aria-labelledby="t-operacao-executivo">
    <div className={styles.agendaTitulo}>
      <h2 id="t-operacao-executivo"><ClipboardCheck aria-hidden size={20} /> Operação de partidas</h2>
      <Link href="/operacao">Todos os jogos e checklists <ChevronRight size={14} aria-hidden /></Link>
    </div>
    <p className={styles.opSubtitulo}>Coordenação dos departamentos do futebol profissional</p>
    {proximo && resumo ? <>
      <div className={styles.opJogo}>
        <div>
          <small>Próxima partida · {data(proximo.data)} {proximo.horario ?? "· Horário a definir"}</small>
          <strong>{adversario(proximo)}</strong>
          <small>{[proximo.competicao, proximo.mando === "casa" ? "Em casa" : proximo.mando === "fora" ? "Fora" : "Campo neutro", proximo.local].filter(Boolean).join(" · ")}</small>
        </div>
        <Link href={`/operacao/${proximo.id}`} className="btn">{proximo.aberto ? "Abrir checklist" : "Planejar partida"}</Link>
      </div>
      <div className={styles.opIndicadores}>
        <div><small>Jogos a preparar</small><b>{jogos.filter(j=>!j.aberto).length}</b></div>
        <div><small>Checklist do próximo jogo</small><b>{proximo.aberto ? `${resumo.concluidas}/${resumo.total}` : "A iniciar"}</b></div>
        <div><small>Tarefas bloqueadas</small><b>{proximo.aberto ? resumo.bloqueadas : "—"}</b></div>
      </div>
      <div className={styles.opSetores}>
        {setoresOperacao(proximo.mando,proximo.aberto,proximo.tarefas).map(setor=><Link key={setor.departamento} className={styles.opSetor} href={`/operacao/${proximo.id}?departamento=${setor.departamento}`}>
          <span>{DEPARTAMENTOS[setor.departamento]}</span>
          <small className={setor.bloqueadas ? styles.nivel_alerta : undefined}>{setor.aberto ? `${setor.concluidas}/${setor.total}${setor.bloqueadas ? " · "+setor.bloqueadas+" bloqueada(s)" : ""}` : setor.previstas+" tarefas previstas"}</small>
          {setor.aberto && <div className={styles.opBarra}><i style={{width:setor.pct+"%"}} /></div>}
        </Link>)}
      </div>
      {seguintes.length>0 && <div className={styles.opSeguintes}><h3>Próximos compromissos</h3><ul className={styles.lista}>{seguintes.slice(0,2).map(j=><li key={j.id}><Link className={styles.evento} href={`/operacao/${j.id}`}><time dateTime={j.data}>{data(j.data).slice(0,5)}</time><span className={styles.alertaTexto}><strong>{adversario(j)}</strong><small>{j.aberto ? `${resumoOperacao(j.tarefas).pct}% concluído` : "Operação ainda não iniciada"}</small></span><ChevronRight size={16} aria-hidden /></Link></li>)}</ul></div>}
    </> : <p className={styles.vazio}><CalendarDays size={17} aria-hidden /> {operacoes ? "Nenhuma partida futura agendada na temporada vigente. Consulte todos os jogos para acompanhar operações anteriores." : "Não foi possível carregar a agenda operacional agora. Você pode abrir a central de partidas pelo atalho."}</p>}
  </section>;
}
