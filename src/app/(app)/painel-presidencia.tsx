import { Acervo } from "@/components/acervo";
import Link from "next/link";
import {
  ArrowDownLeft, ArrowRight, ArrowUpRight, CalendarDays, ChartColumnIncreasing, CheckCircle2, ChevronRight,
  ClipboardCheck, Coins, FileText, HeartPulse, Landmark, Package, Search, ShoppingCart, Utensils, Users, Wallet,
  type LucideIcon,
} from "lucide-react";
import { data, moeda, mesLongo } from "@/lib/format";
import { mesesDoPainel } from "@/lib/painel-presidencia";
import type { DadosPresidencia } from "@/server/painel-presidencia";
import type { Pendencia } from "@/server/pendencias";
import styles from "./presidencia.module.css";

const valor = (v: number | null | undefined) => v == null ? "—" : moeda(v);
const numero = (v: number | null | undefined) => v == null ? "—" : v.toLocaleString("pt-BR");
const APROVACOES = [
  { id: "req-aprovar", titulo: "Requisições de compra", href: "/compras/requisicoes?escopo=aprovar" },
  { id: "ped-aprovar", titulo: "Pedidos de compra", href: "/compras/pedidos?escopo=aprovar" },
  { id: "jur-aprovar", titulo: "Contratos e minutas", href: "/juridico/minutas?status=revisado" },
  { id: "est-autorizar", titulo: "Ajustes de inventário", href: "/estoque/gestao" },
];

function Indicador({ icone: Icone, titulo, valor, detalhe, href, tom }: {
  icone: LucideIcon; titulo: string; valor: string; detalhe: string; href: string; tom?: "azul" | "verde" | "vermelho" | "amarelo";
}) {
  return <Link href={href} className={styles.indicador}>
    <div className={styles.indicadorTopo}><span className={styles[tom ?? "azul"]}><Icone size={18} aria-hidden /></span><ArrowUpRight size={15} aria-hidden /></div>
    <span className={styles.rotulo}>{titulo}</span>
    <strong className={styles.valor}>{valor}</strong>
    <small>{detalhe}</small>
  </Link>;
}

function Secao({ titulo, detalhe, href, link, children, id }: {
  titulo: string; detalhe?: string; href?: string; link?: string; children: React.ReactNode; id?: string;
}) {
  return <section className={styles.secao} id={id}>
    <header className={styles.secaoHeader}>
      <div><h2>{titulo}</h2>{detalhe && <p>{detalhe}</p>}</div>
      {href && <Link href={href} className={styles.link}>{link ?? "Abrir"} <ArrowRight size={14} aria-hidden /></Link>}
    </header>
    {children}
  </section>;
}

function Linha({ titulo, detalhe, valor, href, alerta }: { titulo: string; detalhe?: string; valor: string; href?: string; alerta?: boolean }) {
  const conteudo = <><span><strong>{titulo}</strong>{detalhe && <small>{detalhe}</small>}</span><span className={alerta ? styles.alertaValor : styles.linhaValor}>{valor}</span>{href && <ChevronRight size={15} aria-hidden />}</>;
  return href ? <Link className={styles.linha} href={href}>{conteudo}</Link> : <div className={styles.linha}>{conteudo}</div>;
}

function Vazio({ children }: { children: React.ReactNode }) {
  return <p className={styles.vazio}>{children}</p>;
}

function Orcamento({ d }: { d: DadosPresidencia }) {
  const fin = d.fin;
  const linhas = fin?.meses ?? [];
  const temOrc = linhas.some((l) => l.orcado !== null);
  const temDados = linhas.some((l) => l.orcado !== null || l.comprometido || l.realizado);
  const limite = Math.max(1, ...linhas.flatMap((l) => [l.orcado ?? 0, l.comprometido, l.realizado]));
  return <>
    {fin && <div className={styles.resumoOrc}>
      <div><small>Orçado no mês</small><b>{valor(fin.selecao.orcado)}</b></div>
      <div><small>Comprometido</small><b>{valor(temDados ? fin.selecao.comprometido : null)}</b></div>
      <div><small>Realizado</small><b>{valor(temDados ? fin.selecao.realizado : null)}</b></div>
    </div>}
    {!fin ? <Vazio>Não foi possível consultar o financeiro agora.</Vazio> : !temDados ? (
      <div className={styles.graficoVazio}>
        <ChartColumnIncreasing size={32} aria-hidden />
        <strong>Orçamento da temporada a definir</strong>
        <p>O comparativo será preenchido com as dotações e despesas de {d.ano}. O histórico das temporadas anteriores permanece no Financeiro.</p>
        <Link className={styles.acao} href={`/financeiro/orcamento?temporada=${d.ano}`}>Abrir orçamento <ArrowRight size={14} aria-hidden /></Link>
      </div>
    ) : <>
      {!temOrc && <p className={styles.aviso}>Ainda não há orçamento lançado. As despesas existentes aparecem sem saldo orçamentário.</p>}
      <div className={styles.legenda}>
        <span><i className={styles.corOrcado} /> Orçado</span><span><i className={styles.corComprometido} /> Comprometido</span><span><i className={styles.corRealizado} /> Realizado</span>
      </div>
      <div className={styles.grafico} aria-hidden>
        {linhas.map((l) => <div key={l.mes} className={`${styles.mesGrafico} ${l.mes === d.mes ? styles.mesSelecionado : ""}`}>
          <div className={styles.barras}>
            {([["corOrcado", l.orcado], ["corComprometido", l.comprometido], ["corRealizado", l.realizado]] as const).map(([cor, v]) =>
              <i key={cor} className={styles[cor]} title={valor(v)} style={{ height: `${((v ?? 0) / limite) * 100}%` }} />)}
          </div><span>{mesLongo(l.mes).slice(0, 3)}</span>
        </div>)}
      </div>
      <details className={styles.detalhes}><summary>Ver valores por mês</summary><div className={styles.tabelaScroll}><table><thead><tr><th>Mês</th><th>Orçado</th><th>Comprometido</th><th>Realizado</th></tr></thead><tbody>
        {linhas.map((l) => <tr key={l.mes}><th>{mesLongo(l.mes)}</th><td>{valor(l.orcado)}</td><td>{valor(l.comprometido)}</td><td>{valor(l.realizado)}</td></tr>)}
      </tbody></table></div></details>
    </>}
    <small className={styles.nota}>Por competência. Comprometido inclui obrigações ainda não realizadas, sem duplicar pedidos, notas e títulos.</small>
  </>;
}

function Alertas({ pendencias }: { pendencias: Pendencia[] | null }) {
  const config = pendencias?.filter((p) => p.modulo === "Configurações") ?? [];
  const ordem = { alerta: 0, atencao: 1, info: 2 };
  const lista = pendencias?.filter((p) => p.modulo !== "Configurações" && !APROVACOES.some((a) => a.id === p.id)).sort((a,b) => ordem[a.nivel] - ordem[b.nivel]) ?? [];
  const render = (p: Pendencia) => <Linha key={p.id} titulo={p.titulo} detalhe={p.detalhe} valor={numero(p.qtd)} href={p.href} alerta={p.nivel === "alerta"} />;
  return <>
    {!pendencias ? <Vazio>Não foi possível consultar as pendências.</Vazio> : <>
      {lista.length ? <Acervo lista nome="alertas" limite={5}>{lista.map(render)}</Acervo> : <Vazio>Nenhum alerta operacional identificado.</Vazio>}

      {config.length > 0 && <Linha titulo="Decisões de implantação" detalhe="Configurações e políticas que aguardam definição do clube." valor={String(config.length)} href="/configuracoes" />}
    </>}
  </>;
}

export function PainelPresidencia({ d }: { d: DadosPresidencia }) {
  const f = d.futebol;
  const c = d.comercial;
  const m = d.montagem;
  const aprov = d.pendencias === null ? null : APROVACOES.reduce((s, a) => s + (d.pendencias?.find((p) => p.id === a.id)?.qtd ?? 0), 0);
  const periodo = mesLongo(d.mes);
  const baseFin = `temporada=${d.ano}`;
  const periodoFin = `${baseFin}&de=${d.mes}-01&ate=${d.mes}-${new Date(Date.UTC(d.ano, Number(d.mes.slice(5)), 0)).getUTCDate()}`;
  const gasto = d.compras?.gasto;
  const itensCompra = d.compras ? Object.values(d.compras.pendencias).reduce((s, a) => s + a.qtd, 0) : null;
  return <div className={styles.painel}>
    <header className={styles.hero}>
      <div><h1>Presidência</h1><p>{data(d.hoje)} · Temporada {d.ano}</p></div>
      <div className={styles.periodo}>
        
        <form action="/" method="get"><label htmlFor="mes-presidencia">Referência financeira</label><div><select name="mes" id="mes-presidencia" defaultValue={d.mes}>
          {mesesDoPainel(d.ano).map((mes) => <option key={mes} value={mes}>{mesLongo(mes)}</option>)}
        </select><button type="submit">Aplicar</button></div></form>
        
      </div>
    </header>
    <nav className="toolbar" aria-label="Ações rápidas da Presidência">
      <Link className="btn btn-ghost" href="/processos?tipo=urgencia">Urgência operacional</Link>
      <Link className="btn btn-ghost" href="/processos?tipo=entrevista">Preparar entrevista</Link>
      <Link className="btn btn-ghost" href="/processos?tipo=proposta">Propostas do elenco</Link>
      <Link className="btn btn-ghost" href="/financeiro/fontes">Recursos por CNPJ</Link>
    </nav>

    <Link href="/futebol/profissional" className={styles.elencoAtalho}><span className={styles.elencoIcon}><Users size={26} aria-hidden/></span><span><strong>Elenco profissional</strong><small>Fotos, campograma e ficha 360° de cada atleta · {f?f.total+" cadastrados":"Consultar atletas"}</small></span><ArrowRight size={19} aria-hidden/></Link>
    <div className={styles.tituloFaixa}><h2>Visão financeira</h2><span>{periodo}</span></div>
    <div className={styles.indicadores}>
      <Indicador icone={Wallet} titulo="Saldo em caixa" valor={valor(d.caixa?.saldo)} detalhe={d.caixa ? d.caixa.contas ? `Saldo registrado até hoje · ${d.caixa.contas} ${d.caixa.contas===1?"conta":"contas"}` : "Nenhuma conta ativa cadastrada" : "Consulta indisponível"} href={`/fluxo-de-caixa?${baseFin}`} />
      <Indicador icone={ArrowDownLeft} titulo="Receitas do mês" valor={valor(d.fin?.receitas)} detalhe={d.fin ? d.fin.receitas === null ? "Sem movimentação realizada" : "Valores recebidos até hoje" : "Consulta indisponível"} href={`/financeiro?${periodoFin}`} tom="verde" />
      <Indicador icone={ArrowUpRight} titulo="Despesas do mês" valor={valor(d.fin?.despesas)} detalhe={d.fin ? d.fin.despesas === null ? "Sem movimentação realizada" : "Valores pagos até hoje" : "Consulta indisponível"} href={`/financeiro?${periodoFin}`} tom="vermelho" />
      <Indicador icone={ChartColumnIncreasing} titulo="Orçamento disponível" valor={valor(d.fin?.selecao.saldo)} detalhe={d.fin ? d.fin.selecao.orcado === null ? "Orçamento do mês a definir" : "Orçado menos despesas e compromissos" : "Consulta indisponível"} href={`/financeiro/orcamento?${periodoFin}`} tom={d.fin?.selecao.saldo != null && d.fin.selecao.saldo < 0 ? "vermelho" : "azul"} />
      <Indicador icone={Users} titulo="Folha salarial" valor={valor(d.folha?.bruto)} detalhe={d.folha ? `${d.folha.pessoas} pessoas · Bruto · ${d.folha.fechado ? "Fechada" : "Em aberto"}` : d.folhaConsultada ? "Sem folha de pessoal lançada" : "Consulta indisponível"} href={`/financeiro?${periodoFin}`} />
      <Indicador icone={ClipboardCheck} titulo="Aprovações pendentes" valor={numero(aprov)} detalhe="Decisões identificadas para seu acesso" href="/aprovacoes" tom={aprov ? "amarelo" : "verde"} />
    </div>

    <div className={styles.duo}>
      <Secao titulo="Execução orçamentária" detalhe={`Orçado × comprometido × realizado · ${d.ano}`} href={`/financeiro/orcamento?${baseFin}`} link="Orçamento"><Orcamento d={d} /></Secao>
      <Secao titulo="Central de decisões" detalhe="Fila consolidada e histórico de decisões" id="decisoes" href="/aprovacoes" link="Abrir central">
        {APROVACOES.map((a) => {
          const p = d.pendencias?.find((p) => p.id === a.id);
          return <Linha key={a.id} titulo={a.titulo} valor={numero(d.pendencias ? p?.qtd ?? 0 : null)} href={"/aprovacoes?tipo="+({"req-aprovar":"requisicao","ped-aprovar":"pedido","jur-aprovar":"contrato","est-autorizar":"inventario"} as Record<string,string>)[a.id]} alerta={!!p?.qtd} />;
        })}
        {aprov === 0 && <div className={styles.ok}><CheckCircle2 size={16} aria-hidden /> Nenhuma aprovação identificada neste momento.</div>}
        <div className={styles.atalhosDecisao}><Link href="/aprovacoes?aba=configuracao">Definições do clube</Link><Link href="/financeiro/executivo">Gestão financeira executiva</Link><Link href="/operacao">Operação de partidas</Link><Link href="/financeiro/contas-a-pagar">Contas a pagar</Link><Link href={`/financeiro/orcamento?${baseFin}`}>Definir orçamento</Link></div>
      </Secao>
    </div>

    <div className={styles.tituloFaixa}><h2>Futebol profissional</h2><Link className={styles.link} href="/futebol/profissional">Ver elenco <ArrowRight size={14} aria-hidden /></Link></div>
    <div className={styles.duo}>
      <Secao titulo="Elenco e disponibilidade" detalhe="Situação esportiva atual · sem informações clínicas" href="/saude/disponibilidade" link="Disponibilidade">
        <Link className={styles.link} href="/saude/disponibilidade#fisioterapia"><HeartPulse size={16} aria-hidden /> Boletim da Fisioterapia</Link>
        {f ? <>
          {f.boletim && <Linha titulo="Fisioterapia · acompanhamento ou restrição" detalhe={f.boletim.em + (f.boletim.falha ? " · conferir atualização" : "") + (f.boletim.pendentes ? " · há registros a conferir" : "")} valor={numero(f.boletim.acompanhados)} href="/saude/disponibilidade#fisioterapia" alerta={!!f.boletim.pendentes || f.boletim.falha} />}
          <div className={styles.elencoTotal}><Users size={23} aria-hidden /><b>{f.total}</b><span>atletas no elenco profissional · posição do DM</span></div>
          <div className={styles.disponibilidade}>
            {([[f.disponiveis, "Disponíveis", "verde"], [f.restritos, "Com restrição", "amarelo"], [f.indisponiveis, "Indisponíveis", "vermelho"]] as const).map(([n, label, cor]) =>
              <div className={styles[cor]} key={label}><b>{n}</b><small>{label}</small></div>)}
          </div>
          {f.total > 0 && <div className={styles.barraDisponibilidade} aria-hidden>
            <i style={{ flex: f.disponiveis, background: "#168361" }} /><i style={{ flex: f.restritos, background: "#e1aa29" }} /><i style={{ flex: f.indisponiveis, background: "#cf5257" }} />
          </div>}
          <Linha titulo="Contratos a vencer em 60 dias" detalhe="Datas cadastradas no elenco" valor={numero(f.contratosVencendo)} href="/futebol/profissional" alerta={f.contratosVencendo > 0} />
          {f.contratosVencidos > 0 && <Linha titulo="Datas de contrato vencidas" valor={numero(f.contratosVencidos)} href="/futebol/profissional" alerta />}
          <Linha titulo="Atletas sem data de fim de contrato" valor={numero(f.semContrato)} href="/futebol/profissional" />
          <div className={styles.jogo}><div><small>Próximo jogo · próximos 60 dias</small><b>{f.jogo ? (f.jogo.mando === "fora" ? `${f.jogo.adversario} × CRAC` : `CRAC × ${f.jogo.adversario}`) : "Sem jogo agendado"}</b>
            {f.jogo && <small>{[data(f.jogo.data), f.jogo.horario, f.jogo.competicao].filter(Boolean).join(" · ")}</small>}</div>
            <Link href={f.jogo ? `/operacao/${f.jogo.id}` : "/operacao"} className={styles.link}><CalendarDays size={17} aria-hidden /><span>Operação</span></Link></div>
        </> : <Vazio>Elenco profissional não disponível para consulta.</Vazio>}
      </Secao>
      <Secao titulo="Planejamento de custo do elenco" detalhe="Cenário ativo mais recente · estimativa mensal, não é folha real" href="/futebol/montagem" link="Montagem">
        {m ? <>
          <div className={styles.totalMontagem}><small>{m.nome}</small><b>{valor(m.resumo.total)}</b><span>{m.resumo.atletas} vagas profissionais · {m.resumo.semValor} sem valor definido</span></div>
          <div className={styles.divisaoCusto}>{[["Salários", m.resumo.salario], ["Moradia", m.resumo.moradia], ["Comissões", m.resumo.comissao]].map(([label, n]) => <div key={label}><small>{label}</small><b>{valor(Number(n))}</b></div>)}</div>
          {m.resumo.porSetor.filter((s) => s.atletas > 0).map((s) => <div className={styles.setor} key={s.setor}><span>{s.setor} · {s.atletas}</span><b>{valor(s.total)}</b><div><i style={{ width: `${s.pct}%` }} /></div></div>)}
        </> : <Vazio>Não há cenário ativo da temporada disponível.</Vazio>}
      </Secao>
    </div>

    <div className={styles.duo}>
      <Secao titulo="Receitas comerciais" detalhe={`Patrocínios assinados e movimentações de ${d.ano}`} href="/comercial" link="Comercial">
        <div className={styles.comercialGrid}>
          <div><small>Contratado</small><b>{valor(c?.contratos.length ? c.contratado : null)}</b><span>{c ? `${c.contratos.length} assinatura(s) no ano` : "Consulta indisponível"}</span></div>
          <div><small>Em negociação</small><b>{valor(c?.negociacao.qtd ? c.negociacao.valor : null)}</b><span>{c ? `${c.negociacao.qtd} oportunidade(s)` : "Consulta indisponível"}</span></div>
          <div><small>A receber</small><b>{valor(c?.aReceber.length ? c.aReceberTotal : null)}</b><span>Parcelas com vencimento no ano</span></div>
          <div><small>Recebido</small><b>{valor(c?.recebido.length ? c.recebidoTotal : null)}</b><span>Baixas registradas no ano</span></div>
        </div>
        <p className={styles.subtitulo}>Outras fontes de receita</p>
        {["Sócio-torcedor", "Bilheteria", "Loja oficial"].map((titulo) => <Linha key={titulo} titulo={titulo} detalhe="Integração não concluída" valor="—" />)}
      </Secao>
      <Secao titulo="Alertas e agenda" detalhe="Acompanhamento das áreas do clube" id="pendencias">
        <Alertas pendencias={d.pendencias} />
        <div className={styles.agendaHeader}><h3>Próximos 7 dias</h3><Link className={styles.link} href="/futebol/programacao">Programação <ArrowRight size={13} aria-hidden /></Link></div>
        {d.programacao?.length ? d.programacao.map((e) => <Linha key={e.href} titulo={e.titulo} detalhe={[e.tipo,e.hora,e.local].filter(Boolean).join(" · ")} valor={data(e.data).slice(0,5)} href={e.href} />) : <Vazio>{d.programacao ? "Nenhum treino ou jogo agendado no período." : "Agenda indisponível."}</Vazio>}
      </Secao>
    </div>

    <div className={styles.tituloFaixa}><h2>Gestão dos departamentos</h2><span>Atalhos e situação operacional</span></div>
    <div className={styles.departamentos}>
      <Indicador icone={ShoppingCart} titulo="Compras" valor={numero(itensCompra)} detalhe={gasto?.length ? `${valor(gasto.reduce((s, v) => s + v.valor, 0))} em pedidos aprovados no mês · etapas pendentes` : "Etapas pendentes na operação de compra"} href={`/compras/gestao?mes=${d.mes}`} />
      <Indicador icone={Package} titulo="Almoxarifado" valor={valor(d.estoque?.itens.length ? d.estoque.valorTotal : null)} detalhe={d.estoque ? d.estoque.itens.length ? `${d.estoque.itens.length} itens · ${d.estoque.abaixo.length} abaixo do mínimo` : "Nenhum item de estoque cadastrado" : "Consulta indisponível"} href="/estoque/gestao" />
      <Indicador icone={FileText} titulo="Jurídico" valor={numero(d.juridico?.vigentes)} detalhe={d.juridico ? `Contratos vigentes · ${d.juridico.minutas} minutas em fluxo` : "Consulta indisponível"} href="/juridico/contratos" />
      <Indicador icone={Landmark} titulo="Patrimônio e imóveis" valor={numero(d.propriedades?.totais.imoveis)} detalhe={d.propriedades ? `Imóveis ativos · ${d.propriedades.kpi.manut_abertas} manutenções abertas` : "Consulta indisponível"} href="/patrimonio" />
      <Indicador icone={Utensils} titulo="Nutrição e cozinha" valor={numero(d.cardapios?.length)} detalhe={d.cardapios ? "Cardápios publicados para hoje" : "Consulta indisponível"} href="/nutricao" />
      <Indicador icone={HeartPulse} titulo="Saúde e performance" valor={f ? numero(f.restritos + f.indisponiveis) : "—"} detalhe="Disponibilidade limitada no DM · ver Fisioterapia" href="/saude/disponibilidade" />
      <Link href="/scouting" className={styles.departamentoLink}><Search size={23} aria-hidden /><span><b>Scouting e mercado</b><small>Base de atletas, observações e relatórios</small></span><ChevronRight size={16} aria-hidden /></Link>
      <Link href="/fisiologia" className={styles.departamentoLink}><ChartColumnIncreasing size={23} aria-hidden /><span><b>Fisiologia</b><small>Indicadores de bem-estar e sessões</small></span><ChevronRight size={16} aria-hidden /></Link>
      <Link href="/relatorios/consolidado" className={styles.departamentoLink}><ClipboardCheck size={23} aria-hidden/><span><b>Relatórios consolidados</b><small>Todos os departamentos · PDF e Excel</small></span><ChevronRight size={16} aria-hidden/></Link><Link href="/inteligencia" className={styles.departamentoLink}><Search size={23} aria-hidden/><span><b>Assistente CRAC</b><small>Consultas de gestão e atalhos</small></span><ChevronRight size={16} aria-hidden/></Link><Link href="/rh/alojamento" className={styles.departamentoLink}><Landmark size={23} aria-hidden/><span><b>Alojamento</b><small>{d.alojamento?d.alojamento.reduce((n,x)=>n+x.ocupados,0)+" / "+d.alojamento.reduce((n,x)=>n+x.capacidade,0)+" vagas ocupadas":"Consulta indisponível"}</small></span><ChevronRight size={16} aria-hidden/></Link><Link href="/comercial/comunicacao" className={styles.departamentoLink}><CalendarDays size={23} aria-hidden/><span><b>Comunicação e CRAC TV</b><small>{d.comunicacao?(d.comunicacao.find(x=>x.status==="revisao")?.n??0)+" em revisão · "+(d.comunicacao.find(x=>x.status==="publicado")?.n??0)+" publicadas":"Consulta indisponível"}</small></span><ChevronRight size={16} aria-hidden/></Link><Link href="/rh" className={styles.departamentoLink}><Users size={23} aria-hidden /><span><b>Administrativo e RH</b><small>{d.rh?d.rh.ativos+" vínculos ativos · "+d.rh.docs_vencidos+" documentos vencidos":"Consulta indisponível"}</small></span><ChevronRight size={16} aria-hidden /></Link>
      <Link href="/financeiro" className={styles.departamentoLink}><Coins size={23} aria-hidden /><span><b>Financeiro e histórico</b><small>Temporadas anteriores, receitas e despesas</small></span><ChevronRight size={16} aria-hidden /></Link>
    </div>
    <p className={styles.rodape}>Dados dos módulos do portal · “—” indica valor ainda não registrado ou indisponível · Os indicadores não substituem a conciliação contábil.</p>
  </div>;
}
