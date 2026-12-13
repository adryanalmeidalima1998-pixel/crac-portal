import Link from "next/link";
import { ArrowRight, Bell, CalendarDays, ChevronRight } from "lucide-react";
import { ICONES } from "@/components/icones";
import { ddmm } from "@/lib/futebol/microciclo";
import { inicioPorPerfil } from "@/lib/inicio";
import { hojeBR } from "@/lib/periodo";
import { exigirLogin, PERFIS } from "@/server/auth";
import { agendaDoInicio } from "@/server/inicio";
import { dadosComissao } from "@/server/painel-comissao";
import { PainelComissao } from "./painel-comissao";
import { minhasPendencias, type Pendencia } from "@/server/pendencias";
import styles from "./inicio.module.css";
import { PainelPresidencia } from "./painel-presidencia";
import { dadosPresidencia } from "@/server/painel-presidencia";
import { listarOperacoes } from "@/server/operacao-jogos";
import { PainelOperacaoExecutivo } from "./painel-operacao-executivo";

export const metadata = { title: "Início" };

const NIVEL = {
  alerta: { ordem: 0, label: "Ação" },
  atencao: { ordem: 1, label: "Atenção" },
  info: { ordem: 2, label: "Informativo" },
} satisfies Record<Pendencia["nivel"], { ordem: number; label: string }>;

function ListaAlertas({ alertas }: { alertas: Pendencia[] }) {
  return (
    <ul className={styles.lista}>
      {alertas.map((p) => (
        <li key={p.id}>
          <Link href={p.href} className={styles.alerta}>
            <span className={styles.alertaTexto}>
              <span className={styles.metadados}>
                <span className={styles[`nivel_${p.nivel}`]}>{NIVEL[p.nivel].label}</span>
                <span>{p.modulo}</span>
              </span>
              <strong>{p.titulo}</strong>
              <span className={styles.detalhe}>{p.detalhe}</span>
            </span>
            <ChevronRight aria-hidden size={18} />
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default async function Inicio({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const u = await exigirLogin();
  if (u.perfil === "presidencia") {
    const d = await dadosPresidencia(u, (await searchParams).mes);
    return <PainelPresidencia d={d} nome={u.nome.trim().split(/\s+/)[0]} />;
  }
  const [pendencias, agenda, operacoes,comissao] = await Promise.all([minhasPendencias(u), u.perfil==="comissao"?null:agendaDoInicio(u).catch(()=>null), u.perfil === "executivo" ? listarOperacoes(u).catch(() => null) : null,u.perfil==="comissao"?dadosComissao(u,true).catch(()=>null):null]);
  const { titulo, atalhos, areasDeAlerta } = inicioPorPerfil(u.perfil, comissao?.escopo!=null||agenda !== null);
  const area = (p: Pendencia) => {
    const indice = areasDeAlerta.indexOf(p.modulo);
    return indice < 0 ? areasDeAlerta.length : indice;
  };
  const alertas = (comissao?[...pendencias.filter(p=>!p.id.startsWith("comissao-")),...comissao.alertas]:[...pendencias]).sort((a, b) => NIVEL[a.nivel].ordem - NIVEL[b.nivel].ordem || area(a) - area(b));
  const [principal, ...outros] = atalhos;
  const primeiro = u.nome.trim().split(/\s+/)[0];
  const hoje = hojeBR().iso;
  const data = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: "America/Sao_Paulo" })
    .format(new Date(hoje + "T15:00:00Z"));

  return (
    <div className={styles.inicio}>
      <header className={u.perfil==="comissao"?styles.cabecalho+" "+styles.comCabecalho:styles.cabecalho}>
        <div>
          <p className={styles.perfil}>{PERFIS[u.perfil]} <span aria-hidden>·</span> {data}</p>
          <h1>{titulo}</h1>
          <p className={styles.saudacao}>Olá, {primeiro}.</p>
        </div>
        {principal && (
          <Link href={principal.href} className={styles.principal}>
            {principal.label}
            <ArrowRight aria-hidden size={17} />
          </Link>
        )}
      </header>

      {comissao&&<PainelComissao d={comissao}/>}
      {u.perfil === "executivo" && <PainelOperacaoExecutivo operacoes={operacoes} hoje={hoje} />}

      <div className={styles.paineis}>
        <section id="pendencias" className={styles.painel} aria-labelledby="t-pendencias">
          <h2 id="t-pendencias"><Bell aria-hidden size={18} /> Alertas e pendências</h2>
          {alertas.length ? <ListaAlertas alertas={alertas.slice(0, 6)} /> : (
            <p className={styles.vazio}>Nenhum alerta para o seu acesso no momento.</p>
          )}
          {alertas.length > 6 && (
            <details className={styles.mais}>
              <summary>Ver mais {alertas.length - 6} {alertas.length === 7 ? "alerta" : "alertas"}</summary>
              <ListaAlertas alertas={alertas.slice(6)} />
            </details>
          )}
        </section>

        {(outros.length > 0 || agenda) && (
          <div className={styles.coluna}>
            {outros.length > 0 && (
              <section className={styles.painel} aria-labelledby="t-atalhos">
                <h2 id="t-atalhos">Atalhos do seu acesso</h2>
                <ul className={styles.atalhos}>
                  {outros.map((t) => {
                    const Icone = ICONES[t.icone];
                    return (
                      <li key={t.href}>
                        <Link href={t.href} className={styles.atalho}>
                          <span className={styles.icone}><Icone aria-hidden size={18} /></span>
                          <span>{t.label}</span>
                          <ChevronRight aria-hidden size={16} />
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}
            {agenda && (
              <section className={styles.painel} aria-labelledby="t-agenda">
                <div className={styles.agendaTitulo}>
                  <h2 id="t-agenda"><CalendarDays aria-hidden size={18} /> Agenda do Profissional</h2>
                  <Link href="/futebol/programacao">Ver programação</Link>
                </div>
                {agenda.length ? (
                  <ul className={styles.lista}>
                    {agenda.map((e) => (
                      <li key={e.href}>
                        <Link href={e.href} className={styles.evento}>
                          <time dateTime={e.data}>{e.data === hoje ? "Hoje" : ddmm(e.data)}</time>
                          <span className={styles.alertaTexto}>
                            <strong>{e.titulo}</strong>
                            <small>{[e.tipo, e.hora, e.local].filter(Boolean).join(" · ")}</small>
                          </span>
                          <ChevronRight aria-hidden size={18} />
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : <p className={styles.vazio}>Nenhuma atividade programada de hoje até os próximos sete dias.</p>}
              </section>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
