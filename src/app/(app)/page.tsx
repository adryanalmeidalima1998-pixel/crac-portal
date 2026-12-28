import { GuiaSetor } from "@/components/guia-setor";
import {consultaEstudo} from "@/server/estudo-goiano";
import {redirect} from "next/navigation";
import {referenciaGoiano} from "@/server/previsao";
import {apurar,moedaCent} from "@/lib/previsao";
import { FilaInicio } from "./fila-inicio";
import Link from "next/link";
import { ArrowRight, ArrowUpRight } from "lucide-react";

import { inicioPorPerfil } from "@/lib/inicio";
import { hojeBR } from "@/lib/periodo";
import { exigirLogin } from "@/server/auth";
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
  alerta: { ordem: 0 },
  atencao: { ordem: 1 },
  info: { ordem: 2 },
} satisfies Record<Pendencia["nivel"], { ordem: number }>;

export default async function Inicio({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const u = await exigirLogin();
  if(u.perfil==="fisioterapia")redirect("/fisioterapia");
  const rev=await referenciaGoiano(u);
  const estudo=await consultaEstudo(u);
  const calc=rev&&apurar(rev.dados);
  const goiano=rev&&calc&&<Link className="card toolbar" style={{marginBlock:12,justifyContent:"space-between"}} href={estudo?.lista.length?"/goiano/custos":"/goiano"}><b>Goiano 2027 · Previsão {moedaCent(rev.dados.referencia)}</b><span>{!rev.dados.folha&&estudo?.lista.length?"Folha recebida · Conferir custos":!rev.dados.folha?"Vincular folha à previsão":calc.margem===null?"Conferência pendente":calc.margem<0?"Acima da previsão":calc.alerta?"Faixa de alerta":"Margem projetada "+moedaCent(calc.margem)} ↗</span></Link>;
  if (u.perfil === "presidencia") {
    const d = await dadosPresidencia(u, (await searchParams).mes);
    return <><GuiaSetor perfil={u.perfil}/><Link href="/rotina" className="btn">Protocolos e urgências da equipe</Link>{goiano}<PainelPresidencia d={d} /></>;
  }
  const [pendencias, agenda, operacoes, comissao] = await Promise.all([
    minhasPendencias(u),
    u.perfil === "comissao" ? null : agendaDoInicio(u).catch(() => null),
    u.perfil === "executivo" ? listarOperacoes(u).catch(() => null) : null,
    u.perfil === "comissao" ? dadosComissao(u, true).catch(() => null) : null,
  ]);
  const { titulo, atalhos, areasDeAlerta } = inicioPorPerfil(
    u.perfil,
    comissao?.escopo != null || agenda !== null,
  );
  const area = (p: Pendencia) => {
    const indice = areasDeAlerta.indexOf(p.modulo);
    return indice < 0 ? areasDeAlerta.length : indice;
  };
  const alertas = (
    comissao
      ? [
          ...pendencias.filter((p) => !p.id.startsWith("comissao-")),
          ...comissao.alertas,
        ]
      : [...pendencias]
  ).sort(
    (a, b) => NIVEL[a.nivel].ordem - NIVEL[b.nivel].ordem || area(a) - area(b),
  );
  const [principal, ...outros] = atalhos;
  function mostrarAtalhos(itens: typeof outros) {
    return (
      <ul className={styles.atalhos}>
        {itens.map((t) => {
          return (
            <li key={t.href}>
              <Link href={t.href} className={styles.atalho}>
                <span>{t.label}</span>
                <ArrowUpRight aria-hidden size={16} />
              </Link>
            </li>
          );
        })}
      </ul>
    );
  }

  const hoje = hojeBR().iso;
  const data = new Intl.DateTimeFormat("pt-BR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "America/Sao_Paulo",
  }).format(new Date(hoje + "T15:00:00Z"));

  return (
    <div className={styles.inicio}>
      <GuiaSetor perfil={u.perfil}/>
      <header className={styles.cabecalho}>
        <div>
          <h1>{titulo}</h1>
          <time dateTime={hoje} className={styles.data}>
            {data.charAt(0).toUpperCase() + data.slice(1)}
          </time>
        </div>
        {principal && (
          <Link href={principal.href} className={styles.principal}>
            {principal.label}
            <ArrowRight aria-hidden size={17} />
          </Link>
        )}
      </header>

      {u.perfil==="executivo"&&<Link className="btn" href="/rotina">Tarefas e urgências</Link>}{goiano}{comissao && <PainelComissao d={comissao} />}
      {u.perfil === "executivo" && (
        <PainelOperacaoExecutivo operacoes={operacoes} hoje={hoje} />
      )}

      <div className={styles.paineis}>
        <FilaInicio alertas={alertas} />
        {(outros.length > 0 || agenda) && (
          <div className={styles.coluna}>
            {agenda && (
              <section className={styles.programa} aria-labelledby="t-agenda">
                <div className={styles.agendaTitulo}>
                  <h2 id="t-agenda">Agenda do profissional</h2>
                  <Link
                    href="/futebol/programacao"
                    aria-label="Abrir programação semanal"
                  >
                    <ArrowUpRight size={19} aria-hidden />
                  </Link>
                </div>
                {agenda.length ? (
                  agenda.map((e) => (
                    <Link
                      className={styles.compromisso}
                      key={e.href}
                      href={e.href}
                    >
                      <time dateTime={e.data}>
                        <b>{e.data.slice(-2)}</b>
                        <span>
                          {e.data === hoje
                            ? "Hoje"
                            : new Intl.DateTimeFormat("pt-BR", {
                                month: "short",
                              })
                                .format(new Date(e.data + "T12:00:00Z"))
                                .replace(".", "")}
                        </span>
                      </time>
                      <div>
                        <strong>{e.titulo}</strong>
                        <small>
                          {[e.tipo, e.hora, e.local]
                            .filter(Boolean)
                            .join(" · ")}
                        </small>
                      </div>
                    </Link>
                  ))
                ) : (
                  <p className={styles.vazio}>
                    Nenhuma atividade programada de hoje até os próximos sete
                    dias.
                  </p>
                )}
                <Link className={styles.semana} href="/futebol/programacao">
                  Programação semanal <ArrowRight size={15} />
                </Link>
              </section>
            )}
            {outros.length > 0 && (
              <section className={styles.acessos} aria-labelledby="t-atalhos">
                <h2 id="t-atalhos">Atalhos</h2>
                {mostrarAtalhos(outros.slice(0, 4))}
                {outros.length > 4 && (
                  <details className={styles.outrosAtalhos}>
                    <summary>Mais atalhos ({outros.length - 4})</summary>
                    {mostrarAtalhos(outros.slice(4))}
                  </details>
                )}
              </section>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
