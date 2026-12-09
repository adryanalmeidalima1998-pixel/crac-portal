import "server-only";
import { Page, Text, View } from "@react-pdf/renderer";
import { pedeAcao, type AnaliseMes } from "@/lib/folha/indicadores";
import { GRUPOS } from "@/lib/folha/planilha";
import { compacto, mesCurto, mesLongo, moeda, pct } from "@/lib/format";
import type { dadosExecutivo, dadosMes, dadosPlanejamento } from "./dados";
import { BarrasH, C, Capa, Colunas, COR_GRUPO, Divisao, Documento, Kpis, Leituras, PALETA, Pagina, Rosca, Secao, Tabela, Titulo, s } from "./kit";

const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const pctOu = (v: number | null | undefined) => (v === null || v === undefined ? "-" : pct(v));
const sinal = (v: number) => (v > 0 ? `+${moeda(v)}` : moeda(v));
const n = (v: number) => v.toLocaleString("pt-BR");
const COR_PEND: Record<string, string> = {
  "Contrato a formalizar": C.azul, "Rescisão ou acordo": C.vermelho, "Pagamento a acertar": C.ambar, "Registro e vínculo": C.marinho, "Anotação": C.neutro,
};

function periodoDe(ms: { competencia: string }[]) {
  if (!ms.length) return "";
  const a = ms[0].competencia, b = ms[ms.length - 1].competencia;
  return a === b ? cap(mesLongo(a)) : `${cap(mesLongo(a))} a ${mesLongo(b)}`;
}

/* ---------- Partes reaproveitadas ---------- */

function PaginaElenco({ m, rel, periodo, gerado }: { m: AnaliseMes; rel: string; periodo: string; gerado: string }) {
  const e = m.elenco;
  if (!e.qtd) return null;
  return (
    <Pagina relatorio={rel} periodo={periodo} gerado={gerado}>
      <Titulo kicker={`Elenco · ${mesLongo(m.competencia)}`}>Como a folha do elenco se distribui</Titulo>
      <Kpis colunas={3} itens={[
        { rotulo: "Atletas na folha", valor: n(e.qtd), nota: `Custo do elenco: ${moeda(e.total)}` },
        { rotulo: "Salário médio", valor: moeda(e.media), nota: `Mediana: ${moeda(e.mediana)}`, cor: C.marinho },
        { rotulo: "Maior salário", valor: moeda(e.maior), nota: `Menor: ${moeda(e.menor)}`, cor: C.celeste },
        { rotulo: "Peso dos 5 maiores", valor: pct(e.top5Pct), nota: `${moeda(e.top5)} da folha do elenco`, cor: C.ouro },
        { rotulo: "Parte variável", valor: pct(e.variavelPct), nota: "Assiduidade, postura e gratificação", cor: C.verde },
        { rotulo: "Elenco no custo do mês", valor: pct(m.custo ? e.total / m.bruto : 0), nota: `De ${moeda(m.bruto)} brutos`, cor: C.neutro },
      ]} />
      <View style={s.linhaFlex}>
        <Secao titulo="Custo por posição" nota="Total e quantidade" style={{ flex: 1 }}>
          <BarrasH larguraRotulo={36} itens={e.porPosicao.map((p) => ({ rotulo: p.posicao, valor: p.total, extra: `${p.qtd}` }))} />
          <Text style={[s.nota, { marginTop: 6 }]}>O número ao lado do valor é a quantidade de atletas.</Text>
        </Secao>
        <Secao titulo="Faixas salariais" nota="Atletas por faixa" style={{ flex: 1 }}>
          <BarrasH larguraRotulo={40} formato={(v) => `${v} atleta${v === 1 ? "" : "s"}`} cor={C.marinho}
            itens={e.faixas.map((f) => ({ rotulo: f.faixa, valor: f.qtd }))} />
          <Text style={[s.nota, { marginTop: 6 }]}>{e.faixas.filter((f) => f.qtd).map((f) => `${f.faixa.replace("R$ ", "")}: ${compacto(f.total)}`).join(" · ")}</Text>
        </Secao>
      </View>
      <View style={s.linhaFlex}>
        <Secao titulo="Composição da remuneração" nota="Colunas da planilha" style={{ flex: 1.1 }}>
          <Rosca vertical tamanho={92} centro={compacto(e.total)} subcentro="elenco no mês"
            fatias={e.composicao.map((c, i) => ({ rotulo: c.componente, valor: c.total, cor: c.chave === "nd" ? "#d4d4d8" : PALETA[i % PALETA.length] }))} />
        </Secao>
        <View style={{ flex: 1 }}>
          <Secao titulo="Fixo x variável">
            <Divisao partes={[{ rotulo: "Fixo", valor: e.fixo, cor: C.marinho }, { rotulo: "Variável", valor: e.variavel, cor: C.ouro }]} />
          </Secao>
          <Secao titulo="Maiores salários" nota="Posição e ordem na planilha">
            <BarrasH larguraRotulo={34} cor={C.azul} itens={e.maiores.slice(0, 8).map((x) => ({ rotulo: x.rotulo, valor: x.valor }))} />
          </Secao>
        </View>
      </View>
    </Pagina>
  );
}

function SecaoPendencias({ m, limite = 30, soAcoes }: { m: AnaliseMes; limite?: number; soAcoes?: boolean }) {
  if (!m.pendencias.length) return null;
  const lista = [...m.pendencias].filter((p) => !soAcoes || pedeAcao(p.tipo)).sort((a, b) => (pedeAcao(a.tipo) ? 0 : 1) - (pedeAcao(b.tipo) ? 0 : 1)).slice(0, limite);
  return (
    <>
      <Secao titulo="Pendências anotadas na planilha" nota={`${m.acoes} pedem ação · ${m.pendencias.length} anotações`}>
        <BarrasH larguraRotulo={34} formato={(v) => String(v)} itens={m.pendenciasPorTipo.map((p) => ({ rotulo: p.tipo, valor: p.qtd, cor: COR_PEND[p.tipo] }))} />
      </Secao>
      <View style={[s.card, { marginBottom: 10 }]}>
        <Text style={[s.h2, { marginBottom: 8 }]}>{soAcoes ? "O que pede ação" : "O que está anotado"}</Text>
        <Tabela fonte={7} linhas={lista} colunas={[
          { titulo: "Tipo", largura: 1.3, valor: (x) => x.tipo, estilo: (x) => ({ color: COR_PEND[x.tipo], fontWeight: 700 }) },
          { titulo: "Grupo", largura: 1.3, valor: (x) => x.grupo },
          { titulo: "Quem", largura: 1.2, valor: (x) => x.quem },
          { titulo: "Anotação", largura: 4.2, valor: (x) => x.nota },
        ]} />
        {m.pendencias.length > lista.length ? <Text style={[s.nota, { marginTop: 6 }]}>{`Outras ${m.pendencias.length - lista.length} anotações estão no relatório mensal e no portal.`}</Text> : null}
      </View>
    </>
  );
}

/* ---------- Relatório executivo (período) ---------- */

export function RelatorioExecutivo({ d, gerado }: { d: Awaited<ReturnType<typeof dadosExecutivo>>; gerado: string }) {
  const { serie, erros, totais } = d;
  const ms = serie.meses;
  const c = serie.consolidado;
  const ref = ms[ms.length - 1];
  const periodo = periodoDe(ms);
  const rel = "Relatório executivo da folha";
  const brutoTotal = c.porGrupo.reduce((a, g) => a + g.total, 0);
  const elencoPct = brutoTotal ? (c.porGrupo.find((g) => g.grupo === "Elenco")?.total ?? 0) / brutoTotal : 0;
  const leituras: { texto: string; tom?: "pos" | "neg" | "neutro" }[] = [
    { texto: `O custo do período foi de ${moeda(c.custoTotal)} em ${c.qtdMeses} meses, média de ${moeda(c.custoMedio)} por mês. Nesse ritmo, 12 meses custariam ${moeda(c.projecaoAnual)}.` },
    { texto: `O elenco responde por ${pct(elencoPct)} do custo bruto do período; comissão técnica e prestadores permanentes somam ${pct(brutoTotal ? ((c.porGrupo[1].total + c.porGrupo[2].total) / brutoTotal) : 0)}.` },
  ];
  if (c.maior && c.menor && c.maior.competencia !== c.menor.competencia)
    leituras.push({ texto: `O mês mais caro foi ${mesLongo(c.maior.competencia)} (${moeda(c.maior.custo)}) e o mais barato, ${mesLongo(c.menor.competencia)} (${moeda(c.menor.custo)}).` });
  if (c.mesesComEntradas)
    leituras.push({
      texto: `Nos ${c.mesesComEntradas} meses com entradas na planilha, elas cobriram ${pctOu(c.coberturaMedia)} do custo; ${c.mesesNoVermelho} desses meses fecharam no vermelho. ${c.qtdMeses - c.mesesComEntradas} meses não têm entradas registradas.`,
      tom: c.mesesNoVermelho ? "neg" : "pos",
    });
  if (ref.elenco.qtd)
    leituras.push({ texto: `Em ${mesLongo(ref.competencia)}, os 5 maiores salários concentram ${pct(ref.elenco.top5Pct)} da folha do elenco, e a parte variável (assiduidade, postura, gratificação) é ${pct(ref.elenco.variavelPct)} da remuneração detalhada.` });
  if (c.rescisoes) leituras.push({ texto: `Rescisões (TRCT e multa de FGTS) somam ${moeda(c.rescisoes)} no período.`, tom: "neg" });
  if (ref.acoes) leituras.push({ texto: `A planilha de ${mesLongo(ref.competencia)} tem ${ref.acoes} pendências que pedem ação (contratos, acordos, pagamentos a acertar).`, tom: "neg" });
  if (erros.length) leituras.push({ texto: `A conferência achou total com erro na planilha em ${erros.map((e) => mesLongo(e.competencia)).join(", ")}. Os números deste relatório usam a soma das linhas.`, tom: "neg" });

  // Outras despesas acumuladas por tipo
  const outras = new Map<string, number>();
  for (const m of ms) for (const o of m.outrasPorTipo) outras.set(o.tipo, (outras.get(o.tipo) ?? 0) + o.total);
  const outrasLista = [...outras.entries()].map(([tipo, total]) => ({ tipo, total })).sort((a, b) => b.total - a.total);

  const media = (g: string) => (ms.length ? ms.reduce((a, m) => a + (m.porGrupo.find((x) => x.grupo === g)?.total ?? 0), 0) / ms.length : 0);
  const comparacao = totais
    ? [
      { bloco: "Elenco", planejado: totais.el.salario, realizado: media("Elenco") },
      { bloco: "Comissão técnica", planejado: totais.com.salario, realizado: media("Comissão técnica") },
      { bloco: "Prestadores permanentes", planejado: totais.perm.salario, realizado: media("Prestadores permanentes") },
    ]
    : [];

  return (
    <Documento titulo={`${rel} - ${periodo}`}>
      <Capa titulo="Relatório executivo da folha" subtitulo="Gestão financeira" periodo={periodo} gerado={gerado} destaques={[
        { rotulo: "Custo no período", valor: moeda(c.custoTotal), nota: `${c.qtdMeses} meses` },
        { rotulo: "Média mensal", valor: moeda(c.custoMedio), nota: `Projeção 12 meses: ${moeda(c.projecaoAnual)}` },
        { rotulo: "Entradas registradas", valor: moeda(c.entradasTotal), nota: `${c.mesesComEntradas} meses com entradas` },
      ]} />

      <Pagina relatorio={rel} periodo={periodo} gerado={gerado}>
        <Titulo kicker="Resumo do período">O custo do clube, mês a mês</Titulo>
        <Kpis itens={[
          { rotulo: "Custo acumulado", valor: moeda(c.custoTotal), nota: "Folha e outras despesas, já com descontos", cor: C.vermelho },
          { rotulo: "Custo médio mensal", valor: moeda(c.custoMedio), nota: `Projeção 12 meses: ${moeda(c.projecaoAnual)}`, cor: C.marinho },
          { rotulo: "Entradas registradas", valor: moeda(c.entradasTotal), nota: `Cobertura média: ${pctOu(c.coberturaMedia)}`, cor: C.azul },
          { rotulo: "Meses no vermelho", valor: `${c.mesesNoVermelho} de ${c.mesesComEntradas}`, nota: "Entre os meses com entradas", cor: C.ambar, tom: c.mesesNoVermelho ? "neg" : undefined },
          { rotulo: `Custo de ${mesCurto(ref.competencia)}`, valor: moeda(ref.custo), nota: ref.variacaoPct !== null ? `${ref.variacaoPct > 0 ? "+" : ""}${pct(ref.variacaoPct)} sobre o mês anterior` : "Primeiro mês" },
          { rotulo: "Pessoas na folha", valor: n(ref.pessoas), nota: `${ref.elenco.qtd} atletas em ${mesCurto(ref.competencia)}`, cor: C.celeste },
          { rotulo: "Rescisões no período", valor: moeda(c.rescisoes), nota: "TRCT e multa de FGTS", cor: C.vermelho },
          { rotulo: "Variação no período", valor: pctOu(c.crescimento), nota: `De ${mesCurto(ms[0].competencia)} a ${mesCurto(ref.competencia)}`, cor: C.neutro, tom: c.crescimento !== null && c.crescimento > 0 ? "neg" : "pos" },
        ]} />
        <Secao titulo="Custo por grupo x entradas" nota="Valores brutos da folha por grupo; linha: entradas registradas">
          <Colunas categorias={ms.map((m) => mesCurto(m.competencia))}
            series={GRUPOS.map((g) => ({ nome: g, cor: COR_GRUPO[g], valores: ms.map((m) => m.porGrupo.find((x) => x.grupo === g)?.total ?? 0) }))}
            linha={{ nome: "Entradas", cor: C.verde, valores: ms.map((m) => (m.entradas ? m.entradas : null)) }} />
        </Secao>
        <Secao titulo="Leitura rápida">
          <Leituras itens={leituras} />
        </Secao>
      </Pagina>

      <Pagina relatorio={rel} periodo={periodo} gerado={gerado}>
        <Titulo kicker="Detalhe mensal">Mês a mês</Titulo>
        <View style={[s.card, { marginBottom: 10 }]}>
          <Tabela fonte={6.6} linhas={ms} colunas={[
            { titulo: "Mês", largura: 0.6, valor: (m) => mesCurto(m.competencia), estilo: () => ({ fontWeight: 700 }) },
            { titulo: "Elenco", num: true, valor: (m) => moeda(m.porGrupo[0].total) },
            { titulo: "Prestadores", num: true, valor: (m) => moeda(m.porGrupo[1].total) },
            { titulo: "Comissão", num: true, valor: (m) => moeda(m.porGrupo[2].total) },
            { titulo: "Outras", num: true, valor: (m) => moeda(m.porGrupo[3].total) },
            { titulo: "Custo líquido", num: true, largura: 1.1, valor: (m) => moeda(m.custo), estilo: () => ({ fontWeight: 700 }) },
            { titulo: "Entradas", num: true, valor: (m) => (m.entradas ? moeda(m.entradas) : "-") },
            { titulo: "Saldo", num: true, largura: 1.1, valor: (m) => (m.entradas ? moeda(m.saldo) : "sem entradas"), estilo: (m) => (m.entradas ? { color: m.saldo < 0 ? C.vermelho : C.verde } : { color: C.cinza }) },
            { titulo: "Var.", num: true, largura: 0.7, valor: (m) => (m.variacaoPct === null ? "-" : `${m.variacaoPct > 0 ? "+" : ""}${pct(m.variacaoPct)}`) },
          ]} total={["Total", ...GRUPOS.map((g) => moeda(c.porGrupo.find((x) => x.grupo === g)!.total)), moeda(c.custoTotal), moeda(c.entradasTotal), "", ""]} />
        </View>
        <View style={s.linhaFlex}>
          <Secao titulo="Para onde vai o dinheiro" nota="Acumulado do período" style={{ flex: 1.15 }}>
            <Rosca vertical tamanho={96} centro={compacto(brutoTotal)} subcentro="bruto"
              fatias={c.porGrupo.map((g) => ({ rotulo: g.grupo, valor: g.total, cor: COR_GRUPO[g.grupo] }))} />
          </Secao>
          <Secao titulo="Variação mês a mês" nota="Custo líquido" style={{ flex: 1 }}>
            <BarrasH larguraRotulo={22} formato={sinal}
              itens={ms.filter((m) => m.variacao !== null).map((m) => ({ rotulo: mesCurto(m.competencia), valor: m.variacao!, cor: m.variacao! > 0 ? C.vermelho : C.verde }))} />
          </Secao>
        </View>
        {outrasLista.length ? (
          <Secao titulo="Outras despesas por tipo" nota="Acumulado do período">
            <BarrasH larguraRotulo={34} cor={C.neutro} itens={outrasLista.slice(0, 10).map((o) => ({ rotulo: o.tipo, valor: o.total }))} />
          </Secao>
        ) : null}
      </Pagina>

      <PaginaElenco m={ref} rel={rel} periodo={periodo} gerado={gerado} />

      <Pagina relatorio={rel} periodo={periodo} gerado={gerado}>
        <Titulo kicker="Planejamento e atenção">Planejado, realizado e pendências</Titulo>
        {comparacao.length ? (
          <Secao titulo="Planejado x realizado por mês" nota="Planejado: salários da aba TEMPORADA (sem encargos). Realizado: média mensal da folha">
            <Tabela linhas={comparacao} colunas={[
              { titulo: "Grupo", largura: 1.6, valor: (x) => x.bloco, estilo: () => ({ fontWeight: 700 }) },
              { titulo: "Planejado", num: true, valor: (x) => moeda(x.planejado) },
              { titulo: "Realizado (média)", num: true, valor: (x) => moeda(x.realizado) },
              { titulo: "Diferença", num: true, valor: (x) => sinal(x.realizado - x.planejado), estilo: (x) => ({ color: x.realizado > x.planejado ? C.vermelho : C.verde, fontWeight: 700 }) },
              { titulo: "Realizado / plano", num: true, valor: (x) => (x.planejado ? pct(x.realizado / x.planejado) : "-") },
            ]} />
            {totais ? <Text style={[s.nota, { marginTop: 6 }]}>{`Com encargos (FGTS, 13º, férias), o plano custa ${moeda(totais.mensal.comEncargos)} por mês e ${moeda(totais.temporada.total)} na temporada.`}</Text> : null}
          </Secao>
        ) : null}
        <SecaoPendencias m={ref} limite={14} soAcoes />
        {erros.length ? (
          <Secao titulo="Erros de total na planilha" nota="Os números deste relatório usam a soma das linhas">
            <Leituras itens={erros.flatMap((e) => e.avisos.map((a) => ({ texto: `${cap(mesLongo(e.competencia))}: ${a}`, tom: "neg" as const })))} />
          </Secao>
        ) : null}
      </Pagina>
    </Documento>
  );
}

/* ---------- Relatório mensal ---------- */

export function RelatorioMes({ d, gerado }: { d: NonNullable<Awaited<ReturnType<typeof dadosMes>>>; gerado: string }) {
  const { atual: m, anterior, detalhe } = d;
  const periodo = cap(mesLongo(m.competencia));
  const rel = "Relatório mensal da folha";
  const leituras: { texto: string; tom?: "pos" | "neg" | "neutro" }[] = [];
  if (anterior && m.variacao !== null) {
    const maiores = [...m.variacaoPorGrupo].filter((g) => Math.abs(g.delta) >= 1).sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
    leituras.push({
      texto: `O custo ${m.variacao > 0 ? "subiu" : m.variacao < 0 ? "caiu" : "ficou igual"} ${m.variacao ? `${moeda(Math.abs(m.variacao))} (${pct(Math.abs(m.variacaoPct ?? 0))})` : ""} em relação a ${mesLongo(anterior.competencia)}${maiores[0] ? `, puxado por ${maiores[0].grupo.toLowerCase()} (${sinal(maiores[0].delta)})` : ""}.`,
      tom: m.variacao > 0 ? "neg" : "pos",
    });
  }
  leituras.push(m.entradas
    ? { texto: `As entradas registradas (${moeda(m.entradas)}) cobrem ${pct(m.cobertura)} do custo do mês; saldo de ${moeda(m.saldo)}.`, tom: m.saldo < 0 ? "neg" : "pos" }
    : { texto: "A planilha deste mês não registra entradas; o saldo do mês não pode ser calculado.", tom: "neutro" });
  if (m.antecipacoes) leituras.push({ texto: `Já foram antecipados ${moeda(m.antecipacoes)}; a coluna "a pagar" soma ${moeda(m.aPagar)}.` });
  if (m.rescisoes) leituras.push({ texto: `Rescisões no mês: ${moeda(m.rescisoes)} (TRCT e multa de FGTS).`, tom: "neg" });
  if (detalhe.avisos.some((a) => /somam/.test(a))) leituras.push({ texto: `Atenção: ${detalhe.avisos.filter((a) => /somam/.test(a)).join(" ")}`, tom: "neg" });

  const grupos = GRUPOS.map((g) => ({ g, itens: detalhe.itens.filter((x) => x.grupo === g && (x.remuneracao || x.a_pagar || x.trct)) })).filter((x) => x.itens.length);

  return (
    <Documento titulo={`${rel} - ${periodo}`}>
      <Capa titulo={`Folha de ${mesLongo(m.competencia).split(" ")[0]}`} subtitulo="Relatório mensal" periodo={periodo} gerado={gerado} destaques={[
        { rotulo: "Custo do mês", valor: moeda(m.custo), nota: anterior && m.variacaoPct !== null ? `${m.variacaoPct > 0 ? "+" : ""}${pct(m.variacaoPct)} sobre ${mesCurto(anterior.competencia)}` : undefined },
        { rotulo: "Pessoas na folha", valor: n(m.pessoas), nota: `${m.elenco.qtd} atletas` },
        { rotulo: "Saldo do mês", valor: m.entradas ? moeda(m.saldo) : "sem entradas", nota: m.entradas ? `Entradas de ${moeda(m.entradas)}` : undefined },
      ]} />

      <Pagina relatorio={rel} periodo={periodo} gerado={gerado}>
        <Titulo kicker="Resumo do mês">{`${cap(mesLongo(m.competencia))} em números`}</Titulo>
        <Kpis itens={[
          { rotulo: "Custo líquido", valor: moeda(m.custo), nota: `Bruto ${moeda(m.bruto)} menos ${moeda(m.descontos)} de descontos`, cor: C.vermelho },
          { rotulo: "Entradas", valor: m.entradas ? moeda(m.entradas) : "-", nota: m.entradas ? `Cobertura de ${pct(m.cobertura)}` : "Não registradas", cor: C.azul },
          { rotulo: "Saldo", valor: m.entradas ? moeda(m.saldo) : "-", tom: m.entradas ? (m.saldo < 0 ? "neg" : "pos") : undefined, cor: C.verde },
          { rotulo: "Sobre o mês anterior", valor: m.variacao === null ? "-" : sinal(m.variacao), nota: m.variacaoPct !== null ? pct(m.variacaoPct) : "Primeiro mês", tom: m.variacao ? (m.variacao > 0 ? "neg" : "pos") : undefined, cor: C.neutro },
          { rotulo: "Pessoas", valor: n(m.pessoas), nota: m.porGrupo.filter((g) => g.grupo !== "Outras despesas").map((g) => `${g.pessoas} ${g.grupo === "Elenco" ? "atletas" : g.grupo === "Comissão técnica" ? "comissão" : "prestadores"}`).join(" · "), cor: C.celeste },
          { rotulo: "Antecipações", valor: moeda(m.antecipacoes), cor: C.marinho },
          { rotulo: "A pagar (planilha)", valor: moeda(m.aPagar), cor: C.ambar },
          { rotulo: "Rescisões", valor: moeda(m.rescisoes), nota: "TRCT e multa de FGTS", cor: C.vermelho },
        ]} />
        <View style={s.linhaFlex}>
          <Secao titulo="Custo por grupo" style={{ flex: 1.2 }}>
            <Rosca vertical tamanho={96} centro={compacto(m.bruto)} subcentro="bruto" fatias={m.porGrupo.map((g) => ({ rotulo: g.grupo, valor: g.total, cor: COR_GRUPO[g.grupo] }))} />
          </Secao>
          {anterior ? (
            <Secao titulo={`Variação sobre ${mesCurto(anterior.competencia)}`} nota="Por grupo" style={{ flex: 1 }}>
              <BarrasH larguraRotulo={42} formato={sinal} itens={m.variacaoPorGrupo.map((g) => ({ rotulo: g.grupo, valor: g.delta, cor: g.delta > 0 ? C.vermelho : C.verde }))} />
            </Secao>
          ) : null}
        </View>
        <Secao titulo="Leitura rápida"><Leituras itens={leituras} /></Secao>
        {m.outrasPorTipo.length || detalhe.entradas.length ? (
          <View style={s.linhaFlex}>
            {m.outrasPorTipo.length ? (
              <Secao titulo="Outras despesas" style={{ flex: 1 }}>
                <BarrasH larguraRotulo={40} cor={C.neutro} itens={m.outrasPorTipo.slice(0, 8).map((o) => ({ rotulo: o.tipo, valor: o.total }))} />
              </Secao>
            ) : null}
            {detalhe.entradas.length ? (
              <Secao titulo="Entradas" style={{ flex: 1 }}>
                <BarrasH larguraRotulo={40} cor={C.verde} itens={detalhe.entradas.map((e) => ({ rotulo: e.descricao, valor: e.valor }))} />
              </Secao>
            ) : null}
          </View>
        ) : null}
      </Pagina>

      <PaginaElenco m={m} rel={rel} periodo={periodo} gerado={gerado} />

      {m.pendencias.length ? (
        <Pagina relatorio={rel} periodo={periodo} gerado={gerado}>
          <Titulo kicker="Atenção">Pendências do mês</Titulo>
          <SecaoPendencias m={m} limite={60} />
        </Pagina>
      ) : null}

      <Pagina relatorio={rel} periodo={periodo} gerado={gerado}>
        <Titulo kicker="Folha detalhada">Linha a linha</Titulo>
        {grupos.map(({ g, itens }) => (
          <View key={g} style={{ marginBottom: 16 }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 6, borderLeftWidth: 3, borderLeftColor: COR_GRUPO[g], paddingLeft: 6 }} minPresenceAhead={60}>
              <Text style={[s.h2, { color: COR_GRUPO[g] === C.neutro ? C.tinta : COR_GRUPO[g] }]}>{g}</Text>
              <Text style={s.nota}>{`${itens.length} linhas`}</Text>
            </View>
            <Tabela fonte={7} linhas={itens} colunas={[
              { titulo: "#", largura: 0.35, valor: (x) => String(x.ordem) },
              { titulo: g === "Outras despesas" ? "Item" : "Função", largura: 1.8, valor: (x) => (g === "Outras despesas" ? [x.nome, x.funcao].filter(Boolean).join(" · ") : x.nome || x.funcao || "-") },
              { titulo: "Remuneração", num: true, valor: (x) => (x.remuneracao ? moeda(x.remuneracao) : "-") },
              { titulo: "Desconto", num: true, valor: (x) => (x.desconto ? moeda(x.desconto) : "-") },
              { titulo: "Antecipação", num: true, valor: (x) => (x.antecipacao ? moeda(x.antecipacao) : "-") },
              { titulo: "A pagar", num: true, valor: (x) => (x.a_pagar ? moeda(x.a_pagar) : "-") },
              { titulo: "Rescisão", num: true, valor: (x) => (x.trct || x.multa_fgts ? moeda((x.trct ?? 0) + (x.multa_fgts ?? 0)) : "-") },
            ]} total={["", "Total", moeda(itens.reduce((a, x) => a + (x.remuneracao ?? 0), 0)), moeda(itens.reduce((a, x) => a + (x.desconto ?? 0), 0)),
              moeda(itens.reduce((a, x) => a + (x.antecipacao ?? 0), 0)), moeda(itens.reduce((a, x) => a + (x.a_pagar ?? 0), 0)),
              moeda(itens.reduce((a, x) => a + (x.trct ?? 0) + (x.multa_fgts ?? 0), 0))]} />
          </View>
        ))}
      </Pagina>
    </Documento>
  );
}

/* ---------- Planejamento da temporada ---------- */

export function RelatorioPlanejamento({ d, gerado }: { d: NonNullable<Awaited<ReturnType<typeof dadosPlanejamento>>>; gerado: string }) {
  const { plano, totais: t, parametros: p, serie } = d;
  const rel = "Planejamento da temporada";
  const periodo = `Estudo de custo · ${p.mesesGoiano} meses de Goiano e ${p.mesesSerieD} de Série D`;
  const blocos = ["Prestadores permanentes", "Comissão técnica", "Elenco"] as const;
  const porBloco = { "Prestadores permanentes": t.perm, "Comissão técnica": t.com, "Elenco": t.el };
  const maxV = plano.bicho.reduce((a, b) => a + (b.vitoria ?? 0), 0);
  const maxE = plano.bicho.reduce((a, b) => a + (b.empate ?? 0), 0);
  const realizadoMedio = serie.consolidado.custoMedio;
  return (
    <Documento titulo={`${rel}`}>
      <Capa titulo="Planejamento da temporada" subtitulo="Estudo de custo" periodo={periodo} gerado={gerado} destaques={[
        { rotulo: "Custo mensal com encargos", valor: moeda(t.mensal.comEncargos), nota: `Salários: ${moeda(t.mensal.salario)}` },
        { rotulo: "Temporada completa", valor: moeda(t.temporada.total), nota: "Sem premiação" },
        { rotulo: "Premiação máxima", valor: moeda(maxV), nota: `${plano.bicho.length} jogos, todos vencidos` },
      ]} />

      <Pagina relatorio={rel} periodo={periodo} gerado={gerado}>
        <Titulo kicker="Visão geral">Quanto custa a temporada</Titulo>
        <Kpis itens={[
          { rotulo: "Salários por mês", valor: moeda(t.mensal.salario), nota: `${plano.itens.reduce((a, x) => a + x.quantidade, 0)} vagas planejadas` },
          { rotulo: "Com encargos por mês", valor: moeda(t.mensal.comEncargos), nota: `FGTS ${p.fgts}% · 13º ${p.decimo}% · férias ${p.ferias}%`, cor: C.marinho },
          { rotulo: "Temporada (CLT)", valor: moeda(t.temporada.total), cor: C.vermelho },
          { rotulo: "Folha realizada (média)", valor: moeda(realizadoMedio), nota: `${serie.consolidado.qtdMeses} meses importados`, cor: C.neutro },
        ]} />
        <View>
          <Secao titulo="Custo da temporada por bloco" nota="Com encargos">
            <Rosca tamanho={112} centro={compacto(t.temporada.total)} subcentro="temporada" fatias={[
              { rotulo: `Permanentes (${p.mesesPermanentes} meses)`, valor: t.temporada.permanentes, cor: C.celeste },
              { rotulo: `Comissão técnica (${p.mesesComissao} meses)`, valor: t.temporada.comissao, cor: C.marinho },
              { rotulo: `Elenco no Goiano (${p.mesesGoiano} meses)`, valor: t.temporada.elencoGoiano, cor: C.azul },
              { rotulo: `Elenco na Série D (${p.mesesSerieD} meses)`, valor: t.temporada.elencoSerieD, cor: C.ouro },
            ]} />
          </Secao>
          <Secao titulo="CLT ou terceirização" nota={`Custo mensal · BDI de ${p.bdi}% na terceirização`}>
            <BarrasH larguraRotulo={34} max={Math.max(...blocos.map((b) => porBloco[b].terceirizado))} itens={blocos.flatMap((b) => [
              { rotulo: `${b} · CLT`, valor: porBloco[b].comEncargos, cor: C.azul },
              { rotulo: `${b} · terceirizado`, valor: porBloco[b].terceirizado, cor: C.neutro },
            ])} />
            <Text style={[s.nota, { marginTop: 6 }]}>Custo mensal de cada bloco com encargos (CLT) e via empresa terceirizada.</Text>
          </Secao>
        </View>
        <Secao titulo="Mensal por bloco">
          <Tabela linhas={[...blocos]} colunas={[
            { titulo: "Bloco", largura: 1.6, valor: (b) => b, estilo: () => ({ fontWeight: 700 }) },
            { titulo: "Vagas", num: true, largura: 0.6, valor: (b) => String(plano.itens.filter((x) => x.bloco === b).reduce((a, x) => a + x.quantidade, 0)) },
            { titulo: "Salários", num: true, valor: (b) => moeda(porBloco[b].salario) },
            { titulo: "Com encargos", num: true, valor: (b) => moeda(porBloco[b].comEncargos) },
            { titulo: "Terceirizado", num: true, valor: (b) => moeda(porBloco[b].terceirizado) },
          ]} total={["Total", String(plano.itens.reduce((a, x) => a + x.quantidade, 0)), moeda(t.mensal.salario), moeda(t.mensal.comEncargos), moeda(blocos.reduce((a, b) => a + porBloco[b].terceirizado, 0))]} />
        </Secao>
      </Pagina>

      <Pagina relatorio={rel} periodo={periodo} gerado={gerado}>
        <Titulo kicker="Detalhe">Função por função</Titulo>
        {blocos.map((b) => {
          const xs = plano.itens.filter((x) => x.bloco === b);
          if (!xs.length) return null;
          return (
            <View key={b} style={{ marginBottom: 16 }}>
              <Text style={[s.h2, { marginBottom: 6, borderLeftWidth: 3, borderLeftColor: C.azul, paddingLeft: 6 }]} minPresenceAhead={60}>{b}</Text>
              <Tabela fonte={7} linhas={xs} colunas={[
                { titulo: "Função", largura: 2, valor: (x) => x.funcao },
                { titulo: "Qtd", num: true, largura: 0.5, valor: (x) => String(x.quantidade) },
                { titulo: "Salário", num: true, valor: (x) => moeda(x.salario) },
                { titulo: "Insalub.", num: true, largura: 0.7, valor: (x) => (x.insalubridadePct ? `${x.insalubridadePct}%` : "-") },
                { titulo: "Com encargos", num: true, valor: (x) => moeda((x.salario * (1 + (p.fgts + p.decimo + p.ferias + x.insalubridadePct) / 100)) * x.quantidade) },
                { titulo: "Observação", largura: 2.6, valor: (x) => x.observacao ?? "" },
              ]} />
            </View>
          );
        })}
      </Pagina>

      {plano.bicho.length ? (
        <Pagina relatorio={rel} periodo={periodo} gerado={gerado}>
          <Titulo kicker="Premiação">Bicho por jogo</Titulo>
          <Kpis colunas={3} itens={[
            { rotulo: "Se vencer todos", valor: moeda(maxV), nota: `${plano.bicho.length} jogos`, cor: C.verde },
            { rotulo: "Se empatar todos", valor: moeda(maxE), cor: C.ambar },
            { rotulo: "Média por vitória", valor: moeda(maxV / plano.bicho.length), cor: C.azul },
          ]} />
          <View style={s.card}>
            <Tabela fonte={7.5} linhas={plano.bicho} colunas={[
              { titulo: "Jogo", largura: 0.6, valor: (b) => b.jogo || `${b.ordem}º` },
              ...(plano.bicho.some((b) => b.adversario) ? [{ titulo: "Adversário", largura: 2, valor: (b: (typeof plano.bicho)[number]) => b.adversario ?? "" }] : []),
              { titulo: "Local", largura: 1, valor: (b) => b.local ?? "" },
              { titulo: "Vitória", num: true, valor: (b) => (b.vitoria ? moeda(b.vitoria) : "-") },
              { titulo: "Empate", num: true, valor: (b) => (b.empate ? moeda(b.empate) : "-") },
            ]} total={["Total", ...(plano.bicho.some((b) => b.adversario) ? [""] : []), "", moeda(maxV), moeda(maxE)]} />
          </View>
        </Pagina>
      ) : null}
    </Documento>
  );
}

/** Documento de uma página para quando não há dados. */
export function SemDados({ titulo }: { titulo: string }) {
  return (
    <Documento titulo={titulo}>
      <Page size="A4" style={{ fontFamily: "Geist", padding: 48 }}>
        <Text style={{ fontSize: 16, fontWeight: 900 }}>{titulo}</Text>
        <Text style={{ fontSize: 10, marginTop: 10, color: C.cinza }}>Ainda não há dados importados para este relatório.</Text>
      </Page>
    </Documento>
  );
}
