import Papa from "papaparse";
import { normName } from "./nomes";

export const DOMINIOS_CRAC = [
  ["fadiga", "Fadiga"],
  ["sono", "Qualidade do Sono"],
  ["dorMuscular", "Dor Muscular Geral"],
  ["estresse", "Nível de Estresse"],
  ["humor", "Humor"],
] as const;
type Dominio = (typeof DOMINIOS_CRAC)[number][0];

/** Legenda do questionário CRAC: todas as cinco escalas são favoráveis de 1 a 5. */
const DESCRICOES_CRAC: Record<Dominio, readonly string[]> = {
  fadiga: ["Sempre cansado", "Mais cansado(a) que o normal", "Normal", "Descansado", "Muito descansado"],
  sono: ["Insônia", "Sono inquieto", "Dificuldade de adormecer", "Bom", "Muito tranquilo"],
  dorMuscular: ["Muito dolorido(a)", "Aumento de dores musculares", "Normal", "Sentindo-me bem", "Sentindo-me ótimo(a)"],
  estresse: ["Altamente estressado", "Sentindo-me estressado", "Normal", "Relaxado(a)", "Muito relaxado(a)"],
  humor: ["Muito aborrecido(a)/irritado/triste", "Menos interessado em outras atividades que o normal", "Normal", "Bom humor em geral", "Muito bom humor"],
};
export function descricaoDominioCrac(dominio: Dominio, valor: number | null) {
  return valor !== null && Number.isInteger(valor) && valor >= 1 && valor <= 5 ? DESCRICOES_CRAC[dominio][valor - 1] : null;
}

export const CORES_PRONTIDAO = ["#c52a36", "#cc651d", "#b98a12", "#48a768", "#158044"] as const;
export const CORES_URINA = ["#fafce6", "#fff6b6", "#f9e56c", "#ffdd55", "#ffcb39", "#ffb800", "#f5a000", "#a97500"] as const;
export const CORES_PSE = ["#e4edf2", "#b5d7ea", "#6cbfc9", "#16b960", "#87d631", "#e5eb24", "#fde21c", "#ffc21c", "#ff8c1c", "#f64c18", "#d21321"] as const;
const DESCRICOES_PSE: Partial<Record<number, string>> = {0: "Absolutamente nada", 1: "Extremamente fraco", 2: "Muito fraco", 3: "Moderado", 4: "Pouco forte", 5: "Forte", 7: "Muito forte", 10: "Máximo"};
export const descricaoPse = (valor: number | null) => valor === null ? null : DESCRICOES_PSE[valor] ?? null;

export type ProntidaoCrac = Record<Dominio, number | null> & {
  urina: number | null; temDor: boolean | null; locais: string[];
};
export type RespostaCrac = {
  nome: string; data: string; respondidoEm: string; momento: "pre" | "pos";
  prontidao: ProntidaoCrac | null; pse: number | null; minutos: number | null;
};

const CAMPOS = {
  carimbo: "Carimbo de data/hora",
  atleta: "Atleta",
  atividade: "Atividade",
  dor: "Está sentindo dor localizada em um dos pontos acima?",
  locais: "Dor Localizada",
  urina: "Cor da Urina",
  pse: "Percepção Subjetiva de Esforço",
  minutos: "Tempo da Sessão em minutos (somente números)",
};

function carimbo(valor: string) {
  const m = valor.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (!m) return null;
  const [, dia, mes, ano, hora, minuto, segundo = "00"] = m;
  const data = `${ano}-${mes.padStart(2, "0")}-${dia.padStart(2, "0")}`;
  const respondidoEm = `${data}T${hora.padStart(2, "0")}:${minuto}:${segundo}`;
  const teste = new Date(respondidoEm + "Z");
  return Number.isFinite(teste.getTime()) && teste.toISOString().slice(0, 19) === respondidoEm ? { data, respondidoEm } : null;
}

function numero(valor: string, min: number, max: number, inteiro = true) {
  const t = valor.trim().replace(",", ".");
  if (!/^\d+(?:\.\d+)?$/.test(t)) return null;
  const n = Number(t);
  return n >= min && n <= max && (!inteiro || Number.isInteger(n)) ? n : null;
}

/** Mesma escala favorável do formulário do Ângelo, em fração para os painéis do portal. */
export function notaCrac(p: ProntidaoCrac) {
  const valores = DOMINIOS_CRAC.map(([chave]) => p[chave]);
  return valores.every((v): v is number => v !== null)
    ? valores.reduce((soma, nota) => soma + nota, 0) / 25
    : null;
}

export function lerFormularioCrac(tsv: string) {
  const { data, meta, errors } = Papa.parse<Record<string, string>>(tsv.replace(/^\uFEFF/, ""), {
    delimiter: "\t", header: true, skipEmptyLines: "greedy", transformHeader: normName,
  });
  const campos = [...Object.values(CAMPOS), ...DOMINIOS_CRAC.map(([, h]) => h)];
  if (campos.some((h) => !meta.fields?.includes(normName(h))) ||
      errors.some((e) => e.type === "Quotes" || e.code === "TooManyFields")) {
    throw new Error("Formato da planilha de bem-estar do CRAC inválido.");
  }

  const respostas: RespostaCrac[] = [];
  let invalidas = 0;
  let incompletas = 0;
  for (const linha of data) {
    const get = (h: string) => linha[normName(h)] ?? "";
    const atleta = get(CAMPOS.atleta).trim();
    const stamp = carimbo(get(CAMPOS.carimbo));
    const atividade = normName(get(CAMPOS.atividade));
    if (!stamp || !normName(atleta) || !["PRE ATIVIDADE", "POS ATIVIDADE"].includes(atividade)) {
      invalidas++;
      continue;
    }
    if (atividade === "POS ATIVIDADE") {
      const pse = numero(get(CAMPOS.pse), 0, 10);
      const minutos = numero(get(CAMPOS.minutos), 1, 1440, false);
      if (pse === null || minutos === null) incompletas++;
      if (pse !== null || minutos !== null) respostas.push({ ...stamp, nome: atleta, momento: "pos", prontidao: null, pse, minutos });
      continue;
    }
    const simNao = normName(get(CAMPOS.dor));
    const temDor = simNao === "SIM" ? true : simNao === "NAO" ? false : null;
    const locais = temDor ? [...new Set(get(CAMPOS.locais).split(/[,;\n]/).map((local) => local.trim())
      .filter((local) => local && !/^0(?:\s*-|$)/.test(local)))].slice(0, 38).map((local) => local.slice(0, 100)) : [];
    const dominios = Object.fromEntries(DOMINIOS_CRAC.map(([chave, h]) => [chave, numero(get(h), 1, 5)])) as Record<Dominio, number | null>;
    const prontidao = { ...dominios, urina: numero(get(CAMPOS.urina), 1, 8), temDor, locais };
    if (notaCrac(prontidao) === null || prontidao.urina === null || temDor === null || (temDor && !locais.length)) incompletas++;
    respostas.push({ ...stamp, nome: atleta, momento: "pre", prontidao, pse: null, minutos: null });
  }
  if (data.length && !respostas.length) throw new Error("A planilha não contém respostas reconhecíveis.");
  return { respostas, invalidas, incompletas };
}
