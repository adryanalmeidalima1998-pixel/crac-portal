/**
 * Indicadores da folha e dos custos do clube, calculados a partir dos itens
 * importados. Funções puras: recebem os itens e devolvem números prontos para
 * telas, gráficos e PDFs. Nenhum número aqui é estimado; tudo vem das linhas.
 */
import { COMPONENTES, GRUPOS, type Componente, type Grupo } from "./planilha";

export type ItemBase = {
  competencia: string; // AAAA-MM
  grupo: string;
  ordem: number;
  nome: string | null;
  funcao: string | null;
  remuneracao: number | null;
  componentes: Partial<Record<string, number>>;
  desconto: number | null;
  antecipacao: number | null;
  a_pagar: number | null;
  trct: number | null;
  multa_fgts: number | null;
  observacao: string | null;
};
export type EntradaBase = { competencia: string; descricao: string; valor: number };

const r2 = (n: number) => Math.round(n * 100) / 100;
const soma = (xs: number[]) => r2(xs.reduce((a, x) => a + x, 0));
const v = (x: number | null | undefined) => (typeof x === "number" && Number.isFinite(x) ? x : 0);

export const FIXOS: Componente[] = ["clt", "moradia", "alimentacao", "viagem", "imagem"];
export const VARIAVEIS: Componente[] = ["assid_treino", "assid_jogos", "postura", "gratificacao"];

export const FAIXAS = [
  { rotulo: "Até R$ 3 mil", ate: 3000 },
  { rotulo: "R$ 3 a 6 mil", ate: 6000 },
  { rotulo: "R$ 6 a 10 mil", ate: 10000 },
  { rotulo: "R$ 10 a 15 mil", ate: 15000 },
  { rotulo: "Acima de R$ 15 mil", ate: Infinity },
] as const;

/** "lateral esquerdo" e "Lateral Esquerdo" viram a mesma posição; vazio vira "Sem posição". */
export function normalizarPosicao(f: string | null): string {
  const s = (f ?? "").replace(/\s+/g, " ").trim();
  if (!s) return "Sem posição";
  return s.toLowerCase().replace(/(^|\s)\p{L}/gu, (c) => c.toUpperCase());
}

function mediana(xs: number[]) {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export const TIPOS_PENDENCIA = ["Contrato a formalizar", "Rescisão ou acordo", "Pagamento a acertar", "Registro e vínculo", "Anotação"] as const;
export type TipoPendencia = (typeof TIPOS_PENDENCIA)[number];
/** Registro e anotações são informativos; o resto pede alguém agir. */
export const pedeAcao = (t: TipoPendencia) => t !== "Anotação" && t !== "Registro e vínculo";

/** Classifica as anotações da planilha pelo que pedem. A ordem das regras importa. */
export function tipoPendencia(nota: string): TipoPendencia {
  const s = nota.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (/rescis|acordo|dispens|homolog|aviso indeniz/.test(s)) return "Rescisão ou acordo";
  if (/contrato|recibo|termo|\bnf\b|nota fiscal|\bmei\b/.test(s)) return "Contrato a formalizar";
  if (/pagar|reembols|diminuir|precisamos conversar|acerto|nao consegue/.test(s)) return "Pagamento a acertar";
  if (/registr|\bsaf\b|associacao|vinculo/.test(s)) return "Registro e vínculo";
  return "Anotação";
}

export type AnaliseMes = ReturnType<typeof analisarMes>;

/** Todos os indicadores de um mês. `itens` e `entradas` já filtrados pela competência. */
export function analisarMes(competencia: string, itens: ItemBase[], entradas: EntradaBase[]) {
  const doGrupo = (g: Grupo) => itens.filter((x) => x.grupo === g);
  const pagos = (xs: ItemBase[]) => xs.filter((x) => v(x.remuneracao) > 0);

  const porGrupo = GRUPOS.map((g) => {
    const xs = doGrupo(g);
    return { grupo: g, total: soma(xs.map((x) => v(x.remuneracao))), pessoas: pagos(xs).length };
  });
  const bruto = soma(porGrupo.map((g) => g.total));
  const descontos = soma(itens.map((x) => v(x.desconto)));
  const custo = r2(bruto - descontos);
  const totalEntradas = soma(entradas.map((e) => e.valor));

  // Elenco
  const elenco = pagos(doGrupo("Elenco"));
  const salarios = elenco.map((x) => v(x.remuneracao));
  const totalElenco = soma(salarios);
  const ordenados = [...elenco].sort((a, b) => v(b.remuneracao) - v(a.remuneracao));
  const top5 = soma(ordenados.slice(0, 5).map((x) => v(x.remuneracao)));

  const posicoes = new Map<string, { qtd: number; total: number }>();
  for (const x of elenco) {
    const p = normalizarPosicao(x.funcao);
    const cur = posicoes.get(p) ?? { qtd: 0, total: 0 };
    cur.qtd++; cur.total += v(x.remuneracao);
    posicoes.set(p, cur);
  }
  const porPosicao = [...posicoes.entries()]
    .map(([posicao, p]) => ({ posicao, qtd: p.qtd, total: r2(p.total), media: r2(p.total / p.qtd) }))
    .sort((a, b) => b.total - a.total);

  const faixas = FAIXAS.map((f, i) => {
    const de = i === 0 ? 0 : FAIXAS[i - 1].ate;
    const xs = salarios.filter((s) => s > de && s <= f.ate);
    return { faixa: f.rotulo, qtd: xs.length, total: soma(xs) };
  });

  // Composição da remuneração do elenco
  const comp = (Object.keys(COMPONENTES) as Componente[]).map((k) => ({
    chave: k, componente: COMPONENTES[k], total: soma(elenco.map((x) => v(x.componentes?.[k]))),
  }));
  const detalhado = soma(comp.map((c) => c.total));
  const naoDetalhado = r2(Math.max(0, totalElenco - detalhado));
  const composicao = [...comp.filter((c) => c.total > 0), ...(naoDetalhado > 0.5 ? [{ chave: "nd", componente: "Sem detalhamento", total: naoDetalhado }] : [])]
    .sort((a, b) => b.total - a.total);
  const fixo = soma(comp.filter((c) => FIXOS.includes(c.chave)).map((c) => c.total));
  const variavel = soma(comp.filter((c) => VARIAVEIS.includes(c.chave)).map((c) => c.total));

  // Outras despesas por tipo
  const tipos = new Map<string, number>();
  for (const x of doGrupo("Outras despesas")) {
    if (!v(x.remuneracao)) continue;
    // A função é o tipo de gasto; quando ela é só uma anotação ("LIMITE"), vale o nome da linha.
    const f = (x.funcao ?? "").trim();
    const t = (f && !/^limite$/i.test(f) ? f : x.nome || f || "Outros").trim();
    tipos.set(t, (tipos.get(t) ?? 0) + v(x.remuneracao));
  }
  const outrasPorTipo = [...tipos.entries()].map(([tipo, total]) => ({ tipo, total: r2(total) })).sort((a, b) => b.total - a.total);

  const pendencias = itens
    .filter((x) => x.observacao && x.observacao.trim())
    .map((x) => ({ grupo: x.grupo, quem: x.nome || normalizarPosicao(x.funcao), nota: x.observacao!.trim(), tipo: tipoPendencia(x.observacao!) }));
  const pendenciasPorTipo = TIPOS_PENDENCIA.map((t) => ({ tipo: t, qtd: pendencias.filter((p) => p.tipo === t).length })).filter((t) => t.qtd > 0);

  return {
    competencia,
    custo, bruto, descontos,
    entradas: totalEntradas,
    saldo: r2(totalEntradas - custo),
    cobertura: custo ? totalEntradas / custo : 0,
    porGrupo,
    pessoas: porGrupo.filter((g) => g.grupo !== "Outras despesas").reduce((a, g) => a + g.pessoas, 0),
    pessoal: soma(porGrupo.filter((g) => g.grupo !== "Outras despesas").map((g) => g.total)),
    antecipacoes: soma(itens.map((x) => v(x.antecipacao))),
    aPagar: soma(itens.map((x) => v(x.a_pagar))),
    rescisoes: soma(itens.map((x) => v(x.trct) + v(x.multa_fgts))),
    elenco: {
      qtd: elenco.length,
      total: totalElenco,
      media: elenco.length ? r2(totalElenco / elenco.length) : 0,
      mediana: r2(mediana(salarios)),
      maior: salarios.length ? Math.max(...salarios) : 0,
      menor: salarios.length ? Math.min(...salarios) : 0,
      top5,
      top5Pct: totalElenco ? top5 / totalElenco : 0,
      maiores: ordenados.slice(0, 10).map((x) => ({ rotulo: x.nome || `${normalizarPosicao(x.funcao)} #${x.ordem}`, posicao: normalizarPosicao(x.funcao), valor: v(x.remuneracao) })),
      porPosicao, faixas, composicao, fixo, variavel,
      variavelPct: fixo + variavel ? variavel / (fixo + variavel) : 0,
    },
    outrasPorTipo,
    pendencias,
    pendenciasPorTipo,
    acoes: pendencias.filter((p) => pedeAcao(p.tipo)).length,
  };
}

export type Serie = ReturnType<typeof serieTemporada>;

/** Indicadores de todos os meses + variação mês a mês e consolidado do período. */
export function serieTemporada(itens: ItemBase[], entradas: EntradaBase[]) {
  const comps = [...new Set([...itens.map((x) => x.competencia), ...entradas.map((e) => e.competencia)])].sort();
  const meses = comps.map((c) => analisarMes(c, itens.filter((x) => x.competencia === c), entradas.filter((e) => e.competencia === c)));
  const comVariacao = meses.map((m, i) => {
    const ant = meses[i - 1];
    return {
      ...m,
      variacao: ant ? r2(m.custo - ant.custo) : null,
      variacaoPct: ant && ant.custo ? (m.custo - ant.custo) / ant.custo : null,
      variacaoPorGrupo: ant ? m.porGrupo.map((g) => ({ grupo: g.grupo, delta: r2(g.total - (ant.porGrupo.find((x) => x.grupo === g.grupo)?.total ?? 0)) })) : [],
    };
  });
  const n = meses.length || 1;
  const custoTotal = soma(meses.map((m) => m.custo));
  const entradasTotal = soma(meses.map((m) => m.entradas));
  const comEntradas = meses.filter((m) => m.entradas > 0);
  const maior = [...meses].sort((a, b) => b.custo - a.custo)[0];
  const menor = [...meses].sort((a, b) => a.custo - b.custo)[0];
  const porGrupo = GRUPOS.map((g) => ({ grupo: g, total: soma(meses.map((m) => m.porGrupo.find((x) => x.grupo === g)!.total)) }));
  return {
    meses: comVariacao,
    consolidado: {
      qtdMeses: meses.length,
      custoTotal,
      entradasTotal,
      custoMedio: r2(custoTotal / n),
      projecaoAnual: r2((custoTotal / n) * 12),
      maior: maior ? { competencia: maior.competencia, custo: maior.custo } : null,
      menor: menor ? { competencia: menor.competencia, custo: menor.custo } : null,
      porGrupo,
      rescisoes: soma(meses.map((m) => m.rescisoes)),
      mesesComEntradas: comEntradas.length,
      mesesNoVermelho: comEntradas.filter((m) => m.saldo < 0).length,
      coberturaMedia: comEntradas.length ? soma(comEntradas.map((m) => m.entradas)) / soma(comEntradas.map((m) => m.custo)) : null,
      crescimento: meses.length > 1 && meses[0].custo ? (meses[meses.length - 1].custo - meses[0].custo) / meses[0].custo : null,
    },
  };
}
