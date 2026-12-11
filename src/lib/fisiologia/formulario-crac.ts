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
