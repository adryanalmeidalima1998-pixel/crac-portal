/**
 * Leitura da planilha de folha e custos do CRAC ("IDEIA FINANCEIRO"):
 * uma aba por mês, com blocos de Elenco, Prestadores permanentes, Comissão
 * técnica, Outras despesas e Entradas, e a aba TEMPORADA com o estudo de custo.
 *
 * Regras:
 * - Os blocos são achados pelo texto (título e cabeçalho), não por posição fixa,
 *   porque as abas mudam de mês para mês.
 * - Os totais são recalculados aqui e comparados com o total da própria planilha.
 * - CPF, RG, PIX e telefones nunca são lidos (colunas puladas e texto mascarado).
 */
import { normalizar } from "../finance/importacao";

export const GRUPOS = ["Elenco", "Prestadores permanentes", "Comissão técnica", "Outras despesas"] as const;
export type Grupo = (typeof GRUPOS)[number];

export const COMPONENTES = {
  clt: "CLT",
  moradia: "Auxílio moradia",
  alimentacao: "Auxílio alimentação",
  viagem: "Auxílio viagem",
  imagem: "Direito de imagem",
  assid_treino: "Assiduidade treino",
  assid_jogos: "Assiduidade jogos",
  postura: "Boa postura",
  gratificacao: "Gratificação",
} as const;
export type Componente = keyof typeof COMPONENTES;

export type Item = {
  grupo: Grupo;
  linha: number;
  ordem: number;
  nome: string | null;
  funcao: string | null;
  remuneracao: number | null;
  componentes: Partial<Record<Componente, number>>;
  desconto: number | null;
  antecipacao: number | null;
  aPagar: number | null;
  trct: number | null;
  multaFgts: number | null;
  /** Outras colunas numéricas com o rótulo da planilha (ex.: "12 dias julho", "FGTS"). */
  outros: Record<string, number>;
  contrato: string | null;
  observacao: string | null;
  /** Linha que fica abaixo do TOTAL do bloco na planilha (entra no total geral do mês). */
  foraDoTotal: boolean;
};

export type Entrada = { linha: number; descricao: string; valor: number };
export type Conferencia = { grupo: Grupo; coluna: string; linha: number; planilha: number; conferido: number };

export type Mes = {
  aba: string;
  mes: number; // 1..12
  itens: Item[];
  entradas: Entrada[];
  totalPlanilha: number | null;
  conferencias: Conferencia[];
  avisos: string[];
};

const MESES = ["janeiro", "fevereiro", "marco", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
export const mesDaAba = (nome: string) => {
  const n = normalizar(nome);
  const i = MESES.findIndex((m) => n === m || n.startsWith(m + " ") || n === m.slice(0, 3));
  return i >= 0 ? i + 1 : null;
};

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const txt = (v: unknown) => (v === null || v === undefined ? "" : String(v).replace(/\s+/g, " ").trim());

/** Tira de textos livres qualquer coisa com cara de CPF, CNPJ pessoal, RG ou telefone. */
export function mascarar(s: string): string {
  return s
    .replace(/\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g, "[documento]")
    .replace(/\(?\b\d{2}\)?\s?9?\d{4}-?\d{4}\b/g, "[telefone]")
    .replace(/\b\d{10,14}\b/g, "[número]");
}

type Coluna = "nome" | "funcao" | "remuneracao" | "desconto" | "antecipacao" | "aPagar" | "trct" | "multaFgts" | "contrato" | "sensivel" | "ignorar" | Componente | "outro";

function classificar(cab: string): Coluna {
  const h = normalizar(cab);
  if (!h) return "outro";
  if (/^(cpf|rg|pix|chave pix|telefone|celular|conta|banco|agencia)\b/.test(h)) return "sensivel";
  if (/^(atleta|nome)\b/.test(h)) return "nome";
  if (/^(posicao|funcao)\b/.test(h)) return "funcao";
  if (/^remuneracao|^salario/.test(h)) return "remuneracao";
  if (/^desconto/.test(h)) return "desconto";
  if (/^antecipacao|^adiantamento/.test(h)) return "antecipacao";
  if (/^a pagar/.test(h)) return "aPagar";
  if (/^trct/.test(h)) return "trct";
  if (/multa/.test(h) && /fgts/.test(h)) return "multaFgts";
  if (/^final do contrato|^contrato/.test(h)) return "contrato";
  if (/^clt$/.test(h)) return "clt";
  if (/moradia/.test(h)) return "moradia";
  if (/alimentacao/.test(h)) return "alimentacao";
  if (/viagem/.test(h)) return "viagem";
  if (/imagem/.test(h)) return "imagem";
  if (/as+i+duidade\s+(de\s+)?trein/.test(h)) return "assid_treino";
  if (/as+i+duidade\s+(de\s+)?jogo/.test(h)) return "assid_jogos";
  if (/postura/.test(h)) return "postura";
  if (/gratificacao/.test(h)) return "gratificacao";
  if (/^origem$/.test(h)) return "ignorar";
  return "outro";
}

function grupoDoTitulo(t: string): Grupo | null {
  const h = normalizar(t);
  if (/^elenco\b/.test(h)) return "Elenco";
  if (/^prestadores/.test(h)) return "Prestadores permanentes";
  if (/^comissao/.test(h)) return "Comissão técnica";
  if (/^outras despesas/.test(h)) return "Outras despesas";
  return null;
}

const ehCabecalho = (row: unknown[]) => {
  const h = row.map((c) => normalizar(c));
  return h.some((x) => /^(atleta|nome)$/.test(x)) && h.some((x) => /^(remuneracao|funcao|posicao)/.test(x));
};
const ehTotal = (row: unknown[]) => /^total\b/.test(normalizar(row[0]));
const ehTituloBloco = (row: unknown[]) => grupoDoTitulo(txt(row[0])) !== null;

/** Lê uma aba mensal. */
export function lerMes(aba: string, linhas: unknown[][]): Mes | null {
  const mes = mesDaAba(aba);
  if (!mes) return null;
  const out: Mes = { aba: aba.trim(), mes, itens: [], entradas: [], totalPlanilha: null, conferencias: [], avisos: [] };

  let grupo: Grupo | null = null;
  let mapa: Coluna[] | null = null;
  let rotulos: string[] = [];
  let depoisDoTotal = false;
  let ordem = 0;

  for (let i = 0; i < linhas.length; i++) {
    const row = linhas[i] ?? [];
    const a = txt(row[0]);

    // Título de bloco ("ELENCO SÉRIE D", "PRESTADORES...", "COMISSÃO TÉCNICA", "OUTRAS DESPESAS").
    if (ehTituloBloco(row) && !ehCabecalho(row)) {
      grupo = grupoDoTitulo(a);
      mapa = null;
      depoisDoTotal = false;
      continue;
    }
    if (ehCabecalho(row)) {
      grupo = grupo ?? "Elenco"; // a primeira tabela, sem título, é o elenco
      rotulos = row.map(txt);
      mapa = rotulos.map(classificar);
      // "NOME"/"ATLETA" fica na coluna A (número de ordem) e o nome de fato vem na B, sem título.
      if (mapa[0] === "nome" && !rotulos[1]) mapa[1] = "nome";
      depoisDoTotal = false;
      continue;
    }
    if (!grupo || !mapa) continue;

    if (ehTotal(row)) {
      const g = grupo;
      // Confere o total de remuneração contra a soma das linhas acima.
      (["remuneracao"] as const).forEach((campo) => {
        const col = mapa!.indexOf(campo);
        if (col < 0 || !isNum(row[col])) return;
        const conferido = soma(out.itens.filter((x) => x.grupo === g && !x.foraDoTotal), campo);
        out.conferencias.push({ grupo: g, coluna: rotulos[col] || campo, linha: i + 1, planilha: arred(row[col] as number), conferido });
      });
      depoisDoTotal = true;
      continue;
    }

    // Linha de item: número de ordem na coluna A (ou nome preenchido) e algum valor.
    const temOrdem = isNum(row[0]) || /^\d+$/.test(a);
    if (!temOrdem) continue;
    const item = lerItem(grupo, row, mapa, rotulos, i + 1, ++ordem);
    if (!item) continue;
    if (depoisDoTotal) {
      if (grupo !== "Elenco") continue; // depois do total, só o elenco tem linhas avulsas
      item.foraDoTotal = true;
    }
    out.itens.push(item);
  }

  out.entradas = lerEntradas(linhas);
  out.totalPlanilha = lerTotalMes(linhas);
  for (const c of out.conferencias) {
    if (Math.abs(c.planilha - c.conferido) > 0.5)
      out.avisos.push(
        `${c.grupo}: a fórmula de total da planilha (linha ${c.linha}, ${c.coluna}) dava ${fmt(c.planilha)}; o portal recalculou pelas linhas: ${fmt(c.conferido)} (diferença de ${fmt(c.conferido - c.planilha)}).`,
      );
  }
  if (out.totalPlanilha !== null) {
    const r = resumoMes(out);
    if (Math.abs(r.custo - out.totalPlanilha) > 0.5 && Math.abs(r.liquido - out.totalPlanilha) > 0.5)
      out.avisos.push(
        `Total do mês: a planilha dava ${fmt(out.totalPlanilha)}; o portal recalculou pelos blocos: ${fmt(r.custo)} (${fmt(r.liquido)} já tirando descontos), diferença de ${fmt(r.liquido - out.totalPlanilha)}.`,
      );
  }
  const avulsas = out.itens.filter((x) => x.foraDoTotal);
  if (avulsas.length)
    out.avisos.push(`Elenco: ${avulsas.length} linha(s) abaixo do total da tabela (${fmt(soma(avulsas, "remuneracao"))}) foram incluídas no custo do mês, como faz o total geral da aba.`);
  return out;
}

function lerItem(grupo: Grupo, row: unknown[], mapa: Coluna[], rotulos: string[], linha: number, ordem: number): Item | null {
  const it: Item = {
    grupo, linha, ordem, nome: null, funcao: null, remuneracao: null, componentes: {}, desconto: null, antecipacao: null,
    aPagar: null, trct: null, multaFgts: null, outros: {}, contrato: null, observacao: null, foraDoTotal: false,
  };
  const notas: string[] = [];
  const tamanho = Math.max(row.length, mapa.length);
  for (let c = 1; c < tamanho; c++) {
    const v = row[c];
    if (v === null || v === undefined || txt(v) === "") continue;
    const tipo: Coluna = mapa[c] ?? "outro";
    if (tipo === "sensivel" || tipo === "ignorar") continue;
    if (tipo === "nome") it.nome = txt(v) || null;
    else if (tipo === "funcao") it.funcao = txt(v) || null;
    else if (tipo === "contrato") it.contrato = txt(v) || null;
    else if (isNum(v)) {
      const n = arred(v);
      if (tipo === "remuneracao") it.remuneracao = n;
      else if (tipo === "desconto") it.desconto = n;
      else if (tipo === "antecipacao") it.antecipacao = n;
      else if (tipo === "aPagar") it.aPagar = n;
      else if (tipo === "trct") it.trct = n;
      else if (tipo === "multaFgts") it.multaFgts = n;
      else if (tipo in COMPONENTES) it.componentes[tipo as Componente] = n;
      else {
        // Número em coluna fora do padrão: guarda com o rótulo (ou a letra da coluna), sem somar no custo.
        const rot = txt(rotulos[c]) || `Coluna ${letra(c)}`;
        it.outros[rot.slice(0, 60)] = n;
      }
    } else {
      const s = mascarar(txt(v)).replace(/^\*+\s*/, "");
      if (s && !/^\[(documento|telefone|número)\]$/.test(s)) notas.push(s);
    }
  }
  if (notas.length) it.observacao = notas.join(" · ").slice(0, 500);
  // Na tabela "Outras despesas" o nome é o fornecedor e a função é o tipo de gasto.
  const temValor = it.remuneracao !== null || it.aPagar !== null || it.trct !== null || it.multaFgts !== null || Object.keys(it.componentes).length > 0;
  if (!it.funcao && !it.nome && !temValor) return null;
  return it;
}

function soma(itens: Item[], campo: "remuneracao" | "aPagar") {
  return arred(itens.reduce((a, x) => a + (x[campo] ?? 0), 0));
}
const letra = (i: number) => {
  let s = "";
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
};
const arred = (n: number) => Math.round(n * 100) / 100;
const fmt = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** Bloco de entradas: rótulo "ENTRADAS" e linhas com descrição e valor até "SOMA"/"SALDO". */
function lerEntradas(linhas: unknown[][]): Entrada[] {
  const inicio = linhas.findIndex((r) => (r ?? []).some((c) => /entradas/.test(normalizar(c))));
  if (inicio < 0) return [];
  const out: Entrada[] = [];
  for (let i = inicio; i < linhas.length; i++) {
    const row = linhas[i] ?? [];
    if (i > inicio && row.some((c) => /^(soma|saldo|total de saidas)/.test(normalizar(c)))) break;
    const textos = row.map(txt).filter((s) => s && !/entradas/.test(normalizar(s)) && isNaN(Number(s)));
    const nums = row.filter(isNum);
    if (!nums.length) continue;
    const descricao = mascarar(textos.join(" ").replace(/^\*+\s*/, "")).trim() || "Entrada sem descrição";
    out.push({ linha: i + 1, descricao: descricao.slice(0, 200), valor: arred(nums[0]) });
  }
  return out;
}

function lerTotalMes(linhas: unknown[][]): number | null {
  for (const row of linhas) {
    const r = row ?? [];
    const k = r.findIndex((c) => /^(total mes|custo total mes|estimativa total)/.test(normalizar(c)));
    if (k >= 0) {
      const n = r.slice(k + 1).find(isNum);
      if (isNum(n)) return arred(n);
    }
  }
  return null;
}

/* ---------- Resumo de um mês ---------- */

export function resumoMes(m: Pick<Mes, "itens" | "entradas">) {
  const porGrupo = GRUPOS.map((g) => {
    const it = m.itens.filter((x) => x.grupo === g);
    return {
      grupo: g,
      pessoas: it.length,
      remuneracao: arred(it.reduce((a, x) => a + (x.remuneracao ?? 0), 0)),
      aPagar: arred(it.reduce((a, x) => a + (x.aPagar ?? 0), 0)),
      descontos: arred(it.reduce((a, x) => a + (x.desconto ?? 0), 0)),
      rescisoes: arred(it.reduce((a, x) => a + (x.trct ?? 0) + (x.multaFgts ?? 0), 0)),
    };
  });
  const custo = arred(porGrupo.reduce((a, g) => a + g.remuneracao, 0));
  const descontos = arred(porGrupo.reduce((a, g) => a + g.descontos, 0));
  const entradas = arred(m.entradas.reduce((a, e) => a + e.valor, 0));
  return {
    porGrupo, custo, descontos, liquido: arred(custo - descontos), entradas,
    saldo: arred(entradas - (custo - descontos)), rescisoes: arred(porGrupo.reduce((a, g) => a + g.rescisoes, 0)),
    pessoas: m.itens.filter((x) => x.grupo !== "Outras despesas").length,
  };
}

/* ---------- Aba TEMPORADA (estudo de custo) ---------- */

export type ItemPlano = {
  bloco: "Prestadores permanentes" | "Comissão técnica" | "Elenco";
  linha: number;
  funcao: string;
  salario: number;
  insalubridadePct: number;
  quantidade: number;
  bdiPct: number | null;
  observacao: string | null;
};
export type Plano = { itens: ItemPlano[]; conferencias: Conferencia[]; avisos: string[] };

/**
 * Lê os blocos 1) Prestadores permanentes, 2) Comissão técnica e 3) Elenco.
 * A insalubridade vem como valor; aqui vira percentual do salário, para o simulador.
 */
export function lerTemporada(linhas: unknown[][]): Plano | null {
  const blocos: { re: RegExp; bloco: ItemPlano["bloco"] }[] = [
    { re: /^1\W/, bloco: "Prestadores permanentes" },
    { re: /^2\W/, bloco: "Comissão técnica" },
    { re: /^3\W/, bloco: "Elenco" },
  ];
  const plano: Plano = { itens: [], conferencias: [], avisos: [] };
  let atual: ItemPlano["bloco"] | null = null;
  let mapa: string[] = [];
  for (let i = 0; i < linhas.length; i++) {
    const row = linhas[i] ?? [];
    const a = txt(row[0]);
    const b = blocos.find((x) => x.re.test(a));
    if (b) { atual = b.bloco; mapa = []; continue; }
    if (!atual) continue;
    if (/^funcao$/.test(normalizar(a))) { mapa = row.map((c) => normalizar(c)); continue; }
    if (!mapa.length) continue;
    if (!(isNum(row[0]) || /^\d+$/.test(a))) continue;
    const col = (re: RegExp) => mapa.findIndex((h) => re.test(h));
    const funcao = txt(row[2] ?? row[1]);
    const sal = row[col(/^salario/)];
    if (!funcao || !isNum(sal)) continue;
    const ins = row[col(/^insalubridade/)];
    const q = row[col(/^quant/)];
    const bdiCol = col(/terceirizacao/);
    const bdi = bdiCol >= 0 ? row[bdiCol] : null;
    const notas = row.slice(Math.max(...[col(/^total/), bdiCol, 0]) + 1).filter((c) => typeof c === "string").map((c) => mascarar(txt(c)).replace(/^\*+\s*/, ""));
    plano.itens.push({
      bloco: atual, linha: i + 1, funcao, salario: sal,
      insalubridadePct: isNum(ins) && sal ? arred((ins / sal) * 100) : 0,
      quantidade: isNum(q) && q > 0 ? q : 1,
      bdiPct: isNum(bdi) ? arred(bdi * 100) : null,
      observacao: notas.filter(Boolean).join(" · ") || null,
    });
  }
  return plano.itens.length ? plano : null;
}

export type Parametros = { fgts: number; decimo: number; ferias: number; bdi: number; mesesComissao: number; mesesGoiano: number; mesesSerieD: number; mesesPermanentes: number };
export const PARAMETROS_PADRAO: Parametros = { fgts: 8, decimo: 8.33, ferias: 11.11, bdi: 20, mesesComissao: 10, mesesGoiano: 4, mesesSerieD: 3, mesesPermanentes: 12 };

/** Custo mensal de um item: salário + FGTS + 13º + férias + insalubridade, vezes a quantidade. */
export function custoItem(it: Pick<ItemPlano, "salario" | "insalubridadePct" | "quantidade">, p: Parametros) {
  const enc = it.salario * ((p.fgts + p.decimo + p.ferias + it.insalubridadePct) / 100);
  return { salario: arred(it.salario * it.quantidade), comEncargos: arred((it.salario + enc) * it.quantidade) };
}

export function totaisPlano(itens: ItemPlano[], p: Parametros) {
  const bloco = (b: ItemPlano["bloco"]) => {
    const xs = itens.filter((x) => x.bloco === b).map((x) => custoItem(x, p));
    const salario = arred(xs.reduce((a, x) => a + x.salario, 0));
    const comEncargos = arred(xs.reduce((a, x) => a + x.comEncargos, 0));
    return { salario, comEncargos, terceirizado: arred(comEncargos * (1 + p.bdi / 100)) };
  };
  const perm = bloco("Prestadores permanentes");
  const com = bloco("Comissão técnica");
  const el = bloco("Elenco");
  const mesesElenco = p.mesesGoiano + p.mesesSerieD;
  return {
    perm, com, el,
    mensal: { salario: arred(perm.salario + com.salario + el.salario), comEncargos: arred(perm.comEncargos + com.comEncargos + el.comEncargos) },
    temporada: {
      permanentes: arred(perm.comEncargos * p.mesesPermanentes),
      comissao: arred(com.comEncargos * p.mesesComissao),
      elencoGoiano: arred(el.comEncargos * p.mesesGoiano),
      elencoSerieD: arred(el.comEncargos * p.mesesSerieD),
      total: arred(perm.comEncargos * p.mesesPermanentes + com.comEncargos * p.mesesComissao + el.comEncargos * mesesElenco),
    },
  };
}

/* ---------- Aba BICHO (premiação por jogo) ---------- */

export type Bicho = { ordem: number; jogo: string | null; adversario: string | null; local: string | null; vitoria: number | null; empate: number | null };

export function lerBicho(linhas: unknown[][]): Bicho[] {
  const h = linhas.findIndex((r) => (r ?? []).some((c) => normalizar(c) === "adversario"));
  if (h < 0) return [];
  const cab = (linhas[h] ?? []).map((c) => normalizar(c));
  const sub = (linhas[h + 1] ?? []).map((c) => normalizar(c));
  const col = (re: RegExp) => { const i = cab.findIndex((x) => re.test(x)); return i >= 0 ? i : sub.findIndex((x) => re.test(x)); };
  const cJogo = col(/^jogo/), cAdv = col(/^adversario/), cLocal = col(/^local/), cVit = sub.findIndex((x) => /^vitoria/.test(x)), cEmp = sub.findIndex((x) => /^empate/.test(x));
  const out: Bicho[] = [];
  for (let i = h + 2; i < linhas.length; i++) {
    const r = linhas[i] ?? [];
    if (/^(estimativa|total)/.test(normalizar(r[0]))) break;
    const v = cVit >= 0 && isNum(r[cVit]) ? r[cVit] : null;
    const e = cEmp >= 0 && isNum(r[cEmp]) ? r[cEmp] : null;
    if (v === null && e === null) continue;
    out.push({ ordem: out.length + 1, jogo: txt(r[cJogo]) || null, adversario: txt(r[cAdv]) || null, local: txt(r[cLocal]) || null, vitoria: v as number | null, empate: e as number | null });
  }
  return out;
}

/**
 * A importação corrigiu algum total da planilha (a fórmula dava um valor e o
 * portal recalculou pelas linhas). Aceita o texto antigo dos avisos também.
 */
export const foiCorrigido = (aviso: string) => /o portal recalculou|mas (as linhas|os blocos) somam/.test(aviso);
export const temErroTotal = (avisos: string[]) => avisos.some(foiCorrigido);
