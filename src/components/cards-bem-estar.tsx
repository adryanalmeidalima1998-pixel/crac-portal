import Link from "next/link";
import { Activity, AlertTriangle, CalendarCheck, Satellite, UserRound } from "lucide-react";
import { AtletaLink } from "./atleta-link";
import { Vazio } from "./ui";
import type { LinhaDia } from "@/server/fisiologia/bemestar";
import {
  agruparRegioes, estadoPre, metricasPre, type AbaBemEstar, type ContextoCard,
  type FiltroPre, type OcorrenciaDor,
} from "@/lib/fisiologia/cards-bem-estar";
import { ConferirEnvios } from "./conferir-envios";
import { DOMINIOS_CRAC, CORES_URINA, CORES_PSE, descricaoPse } from "@/lib/fisiologia/formulario-crac";
import styles from "./cards-bem-estar.module.css";

const n = (valor: number | null | undefined, unidade = "") =>
  valor == null ? "—" : valor.toLocaleString("pt-BR", { maximumFractionDigits: 2 }) + unidade;

function Identidade({ linha, contexto }: { linha: LinhaDia; contexto?: ContextoCard }) {
  return <div className={styles.identidade}>
    <div className={styles.foto}>{contexto?.tem_foto
      ? <img src={`/api/fisiologia/atletas/${linha.atleta_id}/foto`} alt="" loading="lazy" width={48} height={48}/>
      : <UserRound size={22} aria-hidden/>}</div>
    <div className={styles.nome}><AtletaLink id={linha.atleta_id}>{linha.nome}</AtletaLink>
      <small>{[contexto?.posicao, linha.equipe].filter(Boolean).join(" · ") || "Atleta"}</small>
    </div>
  </div>;
}
function Barra({ label, valor, max, unidade = "", tom, descricao, cor }: { label: string; valor: number | null; max: number; unidade?: string; tom?: string; descricao?: string | null; cor?: string }) {
  const largura = valor === null ? 0 : Math.max(0, Math.min(100, valor / max * 100));
  return <div className={styles.medida}>
    <div><span>{label}</span><strong>{n(valor, unidade)}</strong></div>
    <div className={styles.trilho}><i className={tom ? styles[tom] : ""} style={{width: largura+"%", backgroundColor: cor}}/></div>
    {descricao && <small className={styles.descricao}>{descricao}</small>}
  </div>;
}
/** A cor representa a opção marcada no formulário; não constitui diagnóstico. */
function Escala({ label, valor, cores, inicio, descricao }: {
  label: string; valor: number | null | undefined; cores: readonly string[]; inicio: number; descricao?:string | null;
}) {
  const valido = typeof valor === "number" && Number.isInteger(valor) && valor >= inicio && valor < inicio + cores.length;
  return <div className={styles.escala}>
    <div className={styles.escalaHead}><span>{label}</span><b>{valido ? n(valor, "/"+(inicio+cores.length-1)) : "Não informado"}</b></div>
    <div className={styles.escalaCores} style={{gridTemplateColumns:`repeat(${cores.length},minmax(0,1fr))`}} role="img"
      aria-label={valido ? `${label}: ${valor} de ${inicio+cores.length-1}` : `${label}: sem resposta`}>
      {cores.map((c,i)=><span key={i} className={valido&&valor===i+inicio?styles.escolhida:""} style={{background:c}} aria-hidden>{i+inicio}</span>)}
    </div>
    {descricao && <small className={styles.descricao}>{descricao}</small>}
  </div>;
}
function Estado({ linha }: { linha: LinhaDia }) {
  const { tom, label } = estadoPre(linha);
  return <span className={`${styles.badge} ${styles[tom]}`}>{label}</span>;
}
function Dor({ o }: { o: OcorrenciaDor }) {
  return <div className={`${styles.dorBox} ${o.intensidade !== null && o.intensidade >= 4 ? styles.dorAlta : ""}`}>
    <div><span><AlertTriangle size={15} aria-hidden/> Dor {o.momento === "pre" ? "pré" : "pós"}</span><b>{o.intensidade === null ? "Relatada" : n(o.intensidade,"/10")}</b></div>
    <p>{o.locais.length ? o.locais.join(" · ") : "Região não informada"}</p>
    {o.intensidade === null && <small>Intensidade não informada no questionário</small>}
  </div>;
}
function Gps({ contexto }: { contexto?: ContextoCard }) {
  if (!contexto) return null;
  return <div className={styles.gps}><Satellite size={15} aria-hidden/>{contexto.gps_sessoes
    ? `GPS do dia anterior · ${contexto.gps_sessoes} ${contexto.gps_sessoes === 1 ? "sessão registrada" : "sessões registradas"}`
    : "Sem GPS registrado no dia anterior"}</div>;
}
function PreCard({ linha, contexto, detalhe, dor, conferir }: { conferir?: string; linha: LinhaDia; contexto?: ContextoCard; detalhe: boolean; dor?: OcorrenciaDor }) {
  const p = linha.pre;
  const { tom } = estadoPre(linha);
  const urina = p?.crac ? p.crac.urina : p?.urina;
  return <article className={`${styles.card} ${styles[tom]}`} data-atleta={linha.atleta_id}>
    <header className={styles.cardHead}><Identidade linha={linha} contexto={contexto}/><Estado linha={linha}/></header>
    <div className={styles.cardBody}>
      {p ? <>
        {detalhe && p.hora && <small className={styles.muted}>Pré · Resposta das {p.hora}</small>}
        <Barra label="Prontidão" valor={p.nota === null ? null : Math.round(p.nota*100)} max={100} unidade="%" tom="prontidao"/>
        {detalhe ? <>
          <div className={styles.indicadores}>{metricasPre(p).map(m => <Barra key={m.label} {...m}/>)}</div>
          <div className={styles.info}>
            <Escala label="Hidratação · cor da urina" valor={urina} cores={CORES_URINA} inicio={1}/>
            {p.peso !== null && <span>Peso registrado <b>{n(p.peso," kg")}</b></span>}
          </div>
          {dor ? <Dor o={dor}/> : p.crac?.temDor === false || p.dor === 0 ? <p className={styles.semDor}>Sem dor localizada relatada</p> : p.crac ? <p className={styles.muted}>Dor localizada: não informada</p> : null}
          {p.hora && p.crac && conferir && <ConferirEnvios key={conferir+p.hora} id={linha.atleta_id} dia={conferir}
            momento="pre" hora={p.hora} valores={DOMINIOS_CRAC.map(([k])=>p.crac![k])}/>}
          {p.gastro && <p className={styles.observacao}><b>Sintomas gastrointestinais:</b> {p.gastro}</p>}
        </> : <p className={styles.muted}>Prontidão para acompanhamento esportivo.</p>}
      </> : <p className={styles.semResposta}>Nenhuma resposta de pré-atividade registrada nesta data.</p>}
      {linha.pos && <div className={styles.linhaPos}><span><Activity size={14} aria-hidden/> Pós registrado</span><b>PSE {n(linha.pos.pse,"/10")} · {n(linha.pos.carga," UA")}</b></div>}
      <Gps contexto={contexto}/>
    </div>
  </article>;
}
function PosCard({ linha, contexto, detalhe, dor, conferir }: { conferir?: string; linha: LinhaDia; contexto?: ContextoCard; detalhe: boolean; dor?: OcorrenciaDor }) {
  const p = linha.pos!;
  return <article className={`${styles.card} ${styles.neutro}`} data-atleta={linha.atleta_id}>
    <header className={styles.cardHead}><Identidade linha={linha} contexto={contexto}/><span className={styles.badge}><CalendarCheck size={13} aria-hidden/> Pós</span></header>
    <div className={styles.cardBody}>
      {detalhe && p.hora && <small className={styles.muted}>Pós · Resposta das {p.hora}</small>}
      <Escala label="PSE (esforço percebido)" valor={p.pse} cores={CORES_PSE} inicio={0} descricao={descricaoPse(p.pse)}/>
      <div className={styles.posMetricas}><div><span>Duração</span><b>{n(p.duracao_min," min")}</b></div><div><span>Carga interna</span><b>{n(p.carga," UA")}</b></div></div>
      <div className={styles.info}><span>Prontidão pré <Estado linha={linha}/></span>{detalhe && p.peso !== null && <span>Peso registrado <b>{n(p.peso," kg")}</b></span>}</div>
      {detalhe && p.hora && conferir && <ConferirEnvios key={conferir+p.hora} id={linha.atleta_id} dia={conferir}
        momento="pos" hora={p.hora} valores={[p.pse, p.duracao_min]}/>}
      {detalhe && dor && <Dor o={dor}/>}
    </div>
  </article>;
}
function DorCard({ linha, contexto, o }: { linha: LinhaDia; contexto?: ContextoCard; o: OcorrenciaDor }) {
  const tom = o.intensidade !== null && o.intensidade >= 4 ? "critico" : "atencao";
  return <article className={`${styles.card} ${styles[tom]}`} data-atleta={linha.atleta_id}>
    <header className={styles.cardHead}><Identidade linha={linha} contexto={contexto}/><span className={styles.badge}>{o.momento === "pre" ? "Pré" : "Pós"}</span></header>
    <div className={styles.cardBody}><Dor o={o}/><div className={styles.info}><span>Prontidão pré <Estado linha={linha}/></span></div></div>
  </article>;
}

export function CardsBemEstar({ linhas, visiveis, contexto, ocorrencias, detalhe, aba, filtro, somenteDorAlta, hoje, href, conferir }: {
  conferir?: string;
  linhas: LinhaDia[]; visiveis: LinhaDia[]; contexto: ContextoCard[]; ocorrencias: OcorrenciaDor[]; detalhe: boolean; aba: AbaBemEstar;
  filtro: FiltroPre; somenteDorAlta: boolean; hoje: boolean; href: string;
}) {
  const ctx = new Map(contexto.map(c => [c.atleta_id,c]));
  const porAtleta = new Map(linhas.map(l => [l.atleta_id,l]));
  const porDor = new Map(ocorrencias.map(o => [`${o.atleta_id}:${o.momento}`,o]));
  const pre = linhas.filter(l => l.pre !== null).length;
  const pos = linhas.filter(l => l.pos !== null);
  const tabs: {id: AbaBemEstar; label: string; total: number}[] = [
    {id:"pre",label:"Pré-treino",total:pre},{id:"pos",label:"Pós-treino / PSE",total:pos.length},
    ...(detalhe ? [{id:"dor" as const,label:"Dor localizada",total:ocorrencias.length}] : []),
  ];
  const dores = somenteDorAlta ? ocorrencias.filter(o => o.intensidade !== null && o.intensidade >= 4) : ocorrencias;
  const filtros: [FiltroPre,string][] = [["todos","Todos"],["respondidos","Responderam"],...(hoje ? [["sem-pre","Sem pré"] as [FiltroPre,string]] : []),["critico","Críticos"],["atencao","Atenção"],["apto","Aptos"]];
  return <section className={styles.painel} aria-labelledby="bem-estar-atletas">
    <div className={styles.titulo}><h2 id="bem-estar-atletas">Acompanhamento individual</h2><small>{aba === "pre" ? "Nas cinco perguntas, 1 é a resposta menos favorável e 5 é a mais favorável." : aba === "pos" ? "A PSE mede o esforço da sessão, de 0 a 10. A prontidão vem do pré-treino." : "Relatos de dor desta data."}</small></div>
    <nav aria-label="Momentos do bem-estar" className={styles.tabs}>{tabs.map(t =>
      <Link key={t.id} href={href+"&aba="+t.id} className={aba===t.id?styles.tabAtiva:""} aria-current={aba===t.id?"page":undefined}>{t.label}<b>{t.total}</b></Link>
    )}</nav>
    {aba === "pre" ? <>
      <div className={styles.filtros}>{filtros.map(([id,label])=><Link key={id} href={href+"&aba=pre&status="+id} aria-current={filtro===id?"true":undefined} className={filtro===id?styles.filtroAtivo:""}>{label}</Link>)}<small>{visiveis.length} atletas</small></div>
      {visiveis.length ? <div className={styles.grid}>{visiveis.map(l => <PreCard key={l.atleta_id} linha={l} contexto={ctx.get(l.atleta_id)} detalhe={detalhe} conferir={conferir} dor={porDor.get(`${l.atleta_id}:pre`)}/>)}</div>
        : <Vazio titulo="Nenhum atleta neste filtro"/>}
    </> : aba==="pos" ? (
      pos.length ? <div className={styles.grid}>{pos.map(l => <PosCard key={l.atleta_id} linha={l} contexto={ctx.get(l.atleta_id)} detalhe={detalhe} conferir={conferir} dor={porDor.get(`${l.atleta_id}:pos`)}/>)}</div>
      : <Vazio titulo="Nenhuma resposta pós-atividade nesta data"/>
    ) : <>
      <div className={styles.filtros}>
        <Link href={href+"&aba=dor"} className={!somenteDorAlta?styles.filtroAtivo:""} aria-current={!somenteDorAlta?"true":undefined}>Todos os relatos</Link>
        {(ocorrencias.some(o=>o.intensidade!==null)||somenteDorAlta)&&<Link href={href+"&aba=dor&dorAlta=1"} className={somenteDorAlta?styles.filtroAtivo:""} aria-current={somenteDorAlta?"true":undefined}>Apenas dor ≥ 4/10</Link>}
        <small>{dores.length} de {ocorrencias.length} ocorrências</small>
      </div>
      {somenteDorAlta&&<p className={styles.muted}>Relatos sem intensidade numérica não entram neste filtro.</p>}
      {dores.length ? (["pre","pos"] as const).map(momento => {
        const grupo = dores.filter(o=>o.momento===momento);
        if(!grupo.length)return null;
        const regioes = agruparRegioes(grupo);
        return <section key={momento} className={styles.grupoDor}>
          <h3>{momento==="pre"?"Pré-treino":"Pós-treino"} · {grupo.length} atletas</h3>
          <div className={styles.regioes}><b>Regiões relatadas</b><div>{regioes.length ? regioes.map(r=><span key={r.local}>{r.local}<strong>{r.total}</strong></span>) : <small>Sem região informada</small>}</div></div>
          <div className={styles.grid}>{grupo.map(o=><DorCard key={`${o.atleta_id}:${o.momento}`} linha={porAtleta.get(o.atleta_id)!} contexto={ctx.get(o.atleta_id)} o={o}/>)}</div>
        </section>;
      }) : <Vazio titulo="Nenhum relato de dor neste filtro"/>}
    </>}
  </section>;
}
