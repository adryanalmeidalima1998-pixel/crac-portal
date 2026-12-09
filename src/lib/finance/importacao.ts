/**
 * Leitura de planilhas financeiras em formatos variados (extrato, contas a pagar,
 * contas a receber, livro caixa) para lançamentos padronizados.
 *
 * Funciona no navegador e no servidor e não depende de banco: o servidor
 * reaproveita estas funções para validar o que o navegador mandou.
 */

export type Tipo = "receita" | "despesa";
export type Situacao = "previsto" | "realizado" | "cancelado";

export const CAMPOS = [
  "data",
  "competencia",
  "vencimento",
  "pagamento",
  "descricao",
  "categoria",
  "grupo",
  "centro_custo",
  "conta",
  "contraparte",
  "documento",
  "valor",
  "entrada",
  "saida",
  "tipo",
  "situacao",
  "observacoes",
] as const;
export type Campo = (typeof CAMPOS)[number];

export const ROTULOS: Record<Campo, string> = {
  data: "Data (lançamento)",
  competencia: "Competência",
  vencimento: "Vencimento",
  pagamento: "Data do pagamento/recebimento",
  descricao: "Descrição/histórico",
  categoria: "Categoria/plano de contas",
  grupo: "Grupo da categoria",
  centro_custo: "Centro de custo/departamento",
  conta: "Conta bancária/caixa",
  contraparte: "Fornecedor/cliente/favorecido",
  documento: "Documento/NF",
  valor: "Valor",
  entrada: "Entrada (crédito)",
  saida: "Saída (débito)",
  tipo: "Tipo (receita/despesa)",
  situacao: "Situação (pago/aberto)",
  observacoes: "Observações",
};

export type Mapeamento = {
  /** Índice da coluna (0 = coluna A) para cada campo usado. */
  colunas: Partial<Record<Campo, number>>;
  /** Tipo quando a linha não diz: "auto" usa o sinal do valor. */
  tipoPadrao: "auto" | Tipo;
  /** Situação quando a planilha não tem coluna de situação nem data de pagamento. */
  situacaoPadrao: "realizado" | "previsto";
};

export type Lancamento = {
  linha: number;
  tipo: Tipo;
  descricao: string;
  categoria: string | null;
  grupo: string | null;
  centro_custo: string | null;
  conta: string | null;
  contraparte: string | null;
  documento: string | null;
  competencia: string;
  vencimento: string | null;
  pagamento: string | null;
  valor: number;
  situacao: Situacao;
  observacoes: string | null;
};

export type Resultado = {
  lancamentos: Lancamento[];
  ignoradas: { linha: number; motivo: string }[];
  erros: { linha: number; motivo: string }[];
};

/* ---------- textos ---------- */

export const normalizar = (s: unknown) =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const texto = (v: unknown): string | null => {
  if (v === null || v === undefined) return null;
  if (v instanceof Date) return dataISO(v);
  const s = String(v).replace(/\s+/g, " ").trim();
  return s ? s.slice(0, 300) : null;
};

/* ---------- valores ---------- */

/** Converte "R$ 1.234,56", "(1.234,56)", "-1234.56", "1,234.56" ou número. */
export function lerValor(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number") return Number.isFinite(v) ? Math.round(v * 100) / 100 : null;
  let s = String(v).trim();
  if (!s) return null;
  let negativo = false;
  if (/^\(.*\)$/.test(s)) {
    negativo = true;
    s = s.slice(1, -1);
  }
  if (/-\s*$/.test(s)) {
    negativo = true;
    s = s.replace(/-\s*$/, "");
  }
  if (/\bD\s*$/i.test(s) && /\d/.test(s)) {
    negativo = true;
    s = s.replace(/\bD\s*$/i, "");
  }
  s = s.replace(/\bC\s*$/i, "");
  s = s.replace(/R\$|\s/gi, "");
  if (s.startsWith("-")) {
    negativo = !negativo;
    s = s.slice(1);
  }
  if (s.startsWith("+")) s = s.slice(1);
  if (!/^[\d.,]+$/.test(s)) return null;
  const virgula = s.lastIndexOf(","),
    ponto = s.lastIndexOf(".");
  if (virgula >= 0 && ponto >= 0) {
    s = virgula > ponto ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  } else if (virgula >= 0) {
    s = /^\d{1,3}(,\d{3})+$/.test(s) && s.split(",").length > 2 ? s.replace(/,/g, "") : s.replace(/\./g, "").replace(",", ".");
  } else if (ponto >= 0 && /^\d{1,3}(\.\d{3})+$/.test(s)) {
    s = s.replace(/\./g, "");
  }
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  return Math.round((negativo ? -n : n) * 100) / 100;
}

/* ---------- datas ---------- */

const pad = (n: number) => String(n).padStart(2, "0");
export const dataISO = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;

const MESES: Record<string, number> = {
  jan: 1, fev: 2, feb: 2, mar: 3, abr: 4, apr: 4, mai: 5, may: 5, jun: 6, jul: 7, ago: 8, aug: 8,
  set: 9, sep: 9, out: 10, oct: 10, nov: 11, dez: 12, dec: 12,
};

function valida(a: number, m: number, d: number): string | null {
  if (a < 100) a += a < 70 ? 2000 : 1900;
  if (a < 2000 || a > 2100 || m < 1 || m > 12 || d < 1) return null;
  const dt = new Date(Date.UTC(a, m - 1, d));
  if (dt.getUTCMonth() !== m - 1) return null;
  return dataISO(dt);
}

/** Aceita data do Excel, número de série, dd/mm/aaaa, aaaa-mm-dd, mm/aaaa e jan/2026. */
export function lerData(v: unknown): string | null {
  if (v === null || v === undefined || v === "") return null;
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : dataISO(v);
  if (typeof v === "number") {
    if (v < 20000 || v > 80000) return null;
    return dataISO(new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86400000));
  }
  const s = String(v).trim().toLowerCase();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
  if (m) return valida(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/.exec(s);
  if (m) return valida(+m[3], +m[2], +m[1]);
  m = /^(\d{1,2})[/.-](\d{4})$/.exec(s);
  if (m) return valida(+m[2], +m[1], 1);
  m = /^([a-zç]{3})[a-zç]*[/.\s-]*(\d{2,4})$/.exec(s);
  if (m && MESES[m[1]]) return valida(+m[2], MESES[m[1]], 1);
  if (/^\d{5}$/.test(s)) return lerData(Number(s));
  return null;
}

/* ---------- tipo e situação ---------- */

export function lerTipo(v: unknown): Tipo | null {
  const s = normalizar(v);
  if (!s) return null;
  if (/^(c|cr|credito|entrada|entradas|receita|receitas|recebimento|recebido|a receber|receber|\+)$/.test(s) || /\b(receita|entrada|credito|recebimento)\b/.test(s)) return "receita";
  if (/^(d|db|debito|saida|saidas|despesa|despesas|pagamento|pago|a pagar|pagar|-)$/.test(s) || /\b(despesa|saida|debito|pagamento|custo)\b/.test(s)) return "despesa";
  return null;
}

export function lerSituacao(v: unknown): Situacao | null {
  const s = normalizar(v);
  if (!s) return null;
  if (/cancel|estorn/.test(s)) return "cancelado";
  if (/^(nao|n|aberto|em aberto|pendente|a pagar|a receber|previsto|agendado|vencido|atrasado)$/.test(s) || /\b(aberto|pendente|previsto|agendado|vencid|atrasad|nao pago)\b/.test(s)) return "previsto";
  if (/^(sim|s|ok|x|pago|paga|recebido|recebida|quitado|quitada|liquidado|baixado|realizado|compensado|efetivado)$/.test(s) || /\b(pago|recebid|quitad|liquidad|baixad|realizad|compensad)\b/.test(s)) return "realizado";
  return null;
}

/* ---------- cabeçalho e mapeamento automático ---------- */

const SINONIMOS: Record<Campo, string[]> = {
  data: ["data", "dt", "data lancamento", "data do lancamento", "data mov", "data movimento", "dia"],
  competencia: ["competencia", "mes competencia", "mes referencia", "referencia", "mes ref", "mes"],
  vencimento: ["vencimento", "data vencimento", "data de vencimento", "venc", "dt venc", "vence em"],
  pagamento: ["pagamento", "data pagamento", "data de pagamento", "data pgto", "dt pgto", "pago em", "data recebimento", "recebido em", "data baixa", "baixa", "liquidacao", "data liquidacao"],
  descricao: ["descricao", "historico", "descricao do lancamento", "lancamento", "discriminacao", "detalhe", "item", "especificacao"],
  categoria: ["categoria", "plano de contas", "plano de conta", "conta contabil", "natureza", "classificacao", "rubrica", "subcategoria"],
  grupo: ["grupo", "grupo de contas", "categoria pai", "macro categoria"],
  centro_custo: ["centro de custo", "centro custo", "cc", "departamento", "setor", "area"],
  conta: ["conta", "conta bancaria", "banco", "caixa", "conta corrente", "origem"],
  contraparte: ["fornecedor", "cliente", "favorecido", "credor", "pagador", "beneficiario", "nome", "razao social", "empresa", "patrocinador"],
  documento: ["documento", "doc", "nf", "nota fiscal", "numero nf", "n nf", "nfe", "numero documento", "nota"],
  valor: ["valor", "valor r", "valor total", "montante", "total", "valor do lancamento", "vlr", "valor liquido", "valor pago", "valor bruto"],
  entrada: ["entrada", "entradas", "credito", "creditos", "receita", "receitas", "recebimentos"],
  saida: ["saida", "saidas", "debito", "debitos", "despesa", "despesas", "pagamentos"],
  tipo: ["tipo", "tipo de lancamento", "operacao", "movimento", "natureza da operacao", "d c", "dc", "e s"],
  situacao: ["situacao", "status", "pago", "quitado", "baixado", "pago sim nao", "realizado"],
  observacoes: ["observacoes", "observacao", "obs", "comentario", "comentarios", "anotacao"],
};

function pontuar(cabecalho: string, campo: Campo): number {
  const h = normalizar(cabecalho);
  if (!h) return 0;
  let best = 0;
  for (const s of SINONIMOS[campo]) {
    if (h === s) best = Math.max(best, 3);
    else if (h.startsWith(s + " ") || h.endsWith(" " + s)) best = Math.max(best, 2);
    else if (s.length > 3 && h.includes(s)) best = Math.max(best, 1);
  }
  return best;
}

/** Encontra a linha de cabeçalho nas 20 primeiras linhas. */
export function acharCabecalho(linhas: unknown[][]): number {
  let melhor = 0,
    pontos = -1;
  for (let i = 0; i < Math.min(20, linhas.length); i++) {
    const row = linhas[i] ?? [];
    const textos = row.filter((c) => typeof c === "string" && c.trim() && !/^[\d.,\s/R$-]+$/.test(c.trim()));
    if (textos.length < 2) continue;
    const score = row.reduce<number>((acc, c) => acc + (CAMPOS.some((f) => pontuar(String(c ?? ""), f) >= 2) ? 2 : 0), 0) + textos.length * 0.1;
    if (score > pontos) {
      pontos = score;
      melhor = i;
    }
  }
  return melhor;
}

/** Sugere a coluna de cada campo pelo nome do cabeçalho. Cada coluna vai para um campo só. */
export function sugerirMapeamento(cabecalho: unknown[]): Mapeamento {
  const candidatos: { campo: Campo; col: number; score: number }[] = [];
  cabecalho.forEach((c, col) => {
    for (const campo of CAMPOS) {
      const score = pontuar(String(c ?? ""), campo);
      if (score) candidatos.push({ campo, col, score });
    }
  });
  candidatos.sort((a, b) => b.score - a.score || a.col - b.col);
  const colunas: Partial<Record<Campo, number>> = {};
  const usadas = new Set<number>();
  for (const c of candidatos) {
    if (colunas[c.campo] !== undefined || usadas.has(c.col)) continue;
    colunas[c.campo] = c.col;
    usadas.add(c.col);
  }
  // Com Entrada e Saída separadas, "Valor" costuma ser saldo: não usa.
  if (colunas.entrada !== undefined && colunas.saida !== undefined && colunas.valor !== undefined) {
    const h = normalizar(cabecalho[colunas.valor]);
    if (/saldo/.test(h)) delete colunas.valor;
  }
  return { colunas, tipoPadrao: "auto", situacaoPadrao: "realizado" };
}

/* ---------- conversão ---------- */

const IGNORAR = /^(total|totais|subtotal|sub total|saldo|saldo anterior|saldo final|saldo inicial|saldo do dia|transporte|a transportar)\b/;

export function converter(linhas: unknown[][], linhaCabecalho: number, map: Mapeamento): Resultado {
  const col = map.colunas;
  const get = (row: unknown[], campo: Campo) => (col[campo] === undefined ? undefined : row[col[campo] as number]);
  const out: Resultado = { lancamentos: [], ignoradas: [], erros: [] };

  for (let i = linhaCabecalho + 1; i < linhas.length; i++) {
    const row = linhas[i] ?? [];
    const linha = i + 1; // número da linha como aparece no Excel
    if (!row.some((c) => c !== null && c !== undefined && String(c).trim() !== "")) continue;

    const descricaoBruta = texto(get(row, "descricao"));
    if (descricaoBruta && IGNORAR.test(normalizar(descricaoBruta))) {
      out.ignoradas.push({ linha, motivo: "Linha de total ou saldo" });
      continue;
    }

    // Valor e tipo
    let valor: number | null = null;
    let tipo: Tipo | null = lerTipo(get(row, "tipo"));
    const entrada = lerValor(get(row, "entrada"));
    const saida = lerValor(get(row, "saida"));
    if (col.entrada !== undefined || col.saida !== undefined) {
      const e = Math.abs(entrada ?? 0),
        s = Math.abs(saida ?? 0);
      if (e && s) {
        out.erros.push({ linha, motivo: "Entrada e saída preenchidas na mesma linha" });
        continue;
      }
      if (e) {
        valor = e;
        tipo = tipo ?? "receita";
      } else if (s) {
        valor = s;
        tipo = tipo ?? "despesa";
      }
    }
    if (valor === null) {
      const v = lerValor(get(row, "valor"));
      if (v !== null && v !== 0) {
        valor = Math.abs(v);
        if (!tipo) tipo = map.tipoPadrao !== "auto" ? map.tipoPadrao : v < 0 ? "despesa" : "receita";
      }
    }
    if (valor === null || valor === 0) {
      const temValorBruto = [get(row, "valor"), get(row, "entrada"), get(row, "saida")].some((x) => x !== undefined && x !== null && String(x).trim() !== "");
      if (temValorBruto && valor === null) out.erros.push({ linha, motivo: "Valor ilegível" });
      else out.ignoradas.push({ linha, motivo: "Sem valor" });
      continue;
    }
    if (!tipo) tipo = map.tipoPadrao === "auto" ? "despesa" : map.tipoPadrao;
    if (valor > 999_999_999) {
      out.erros.push({ linha, motivo: "Valor fora do esperado" });
      continue;
    }

    // Datas
    const data = lerData(get(row, "data"));
    const vencimento = lerData(get(row, "vencimento"));
    let pagamento = lerData(get(row, "pagamento"));
    const competencia = lerData(get(row, "competencia")) ?? data ?? vencimento ?? pagamento;
    if (!competencia) {
      out.erros.push({ linha, motivo: "Sem data válida" });
      continue;
    }

    // Situação
    let situacao: Situacao | null = lerSituacao(get(row, "situacao"));
    if (!situacao) {
      if (pagamento) situacao = "realizado";
      else if (col.pagamento !== undefined) situacao = "previsto";
      else situacao = map.situacaoPadrao;
    }
    if (situacao === "realizado" && !pagamento) pagamento = data ?? vencimento ?? competencia;
    if (situacao !== "realizado") pagamento = null;

    const categoria = texto(get(row, "categoria"));
    const contraparte = texto(get(row, "contraparte"));
    out.lancamentos.push({
      linha,
      tipo,
      descricao: descricaoBruta ?? categoria ?? contraparte ?? "Sem descrição",
      categoria,
      grupo: texto(get(row, "grupo")),
      centro_custo: texto(get(row, "centro_custo")),
      conta: texto(get(row, "conta")),
      contraparte,
      documento: texto(get(row, "documento")),
      competencia,
      vencimento: vencimento ?? (situacao === "previsto" ? competencia : null),
      pagamento,
      valor,
      situacao,
      observacoes: texto(get(row, "observacoes")),
    });
  }
  return out;
}

/** Resumo para a tela de conferência antes de gravar. */
export function resumo(l: Lancamento[]) {
  const soma = (f: (x: Lancamento) => boolean) => Math.round(l.filter(f).reduce((a, x) => a + x.valor, 0) * 100) / 100;
  const datas = l.map((x) => x.competencia).sort();
  return {
    total: l.length,
    receitas: soma((x) => x.tipo === "receita"),
    despesas: soma((x) => x.tipo === "despesa"),
    realizados: l.filter((x) => x.situacao === "realizado").length,
    previstos: l.filter((x) => x.situacao === "previsto").length,
    de: datas[0] ?? null,
    ate: datas[datas.length - 1] ?? null,
  };
}
