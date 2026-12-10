/**
 * Regras puras da Fisiologia (servem às telas, às rotas e aos testes).
 * Métricas, unidades e filtros do GPS do Guarani (app/fisiologia/gps/semanal e destaques); nota de bem-estar e
 * faixas Apto/Atenção/Crítico do app/fisiologia/bem-estar (calcWellness e getScoreStyle).
 */
import { camposCsv, numero } from "./catapult";

export type Metrica = "distancia" | "hsr" | "sprint" | "n_sprints" | "aceleracoes" | "desaceleracoes" | "vel_max";
export const METRICAS: { chave: Metrica; rotulo: string; unidade: "m" | "km/h" | "" }[] = [
  { chave: "distancia", rotulo: "Distância total", unidade: "m" },
  { chave: "hsr", rotulo: "HSR > 20 km/h", unidade: "m" },
  { chave: "sprint", rotulo: "Sprint > 25 km/h", unidade: "m" },
  { chave: "n_sprints", rotulo: "Nº de sprints", unidade: "" },
  { chave: "aceleracoes", rotulo: "Acelerações", unidade: "" },
  { chave: "desaceleracoes", rotulo: "Desacelerações", unidade: "" },
  { chave: "vel_max", rotulo: "Vel. máxima", unidade: "km/h" },
];
export const TIPOS_SESSAO = ["Treino", "Jogo", "Goleiros", "Recuperação"] as const;
export const PERIODOS = ["Manhã", "Tarde", "Noite"] as const;

/** Como o Guarani mostra: metros acima de 1000 viram km com 2 casas; km/h com 1 casa. */
export function formatar(v: number, unidade: string): string {
  if (unidade === "m" && v >= 1000) return `${(v / 1000).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} km`;
  if (unidade === "km/h") return `${v.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km/h`;
  const s = Number.isInteger(v) ? v.toLocaleString("pt-BR") : v.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
  return unidade ? `${s} ${unidade}` : s;
}

/** Segunda-feira da semana da data (AAAA-MM-DD), como o filtro padrão do semanal do Guarani. */
export function inicioDaSemana(iso: string): string {
  const d = new Date(`${iso}T12:00:00Z`);
  const dow = d.getUTCDay();
  d.setUTCDate(d.getUTCDate() - (dow === 0 ? 6 : dow - 1));
  return d.toISOString().slice(0, 10);
}
export function somarDias(iso: string, n: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

type LinhaAcum = { atleta_id: number; nome: string; posicao: string | null } & Record<Metrica, number>;
export type Acumulado = LinhaAcum & { sessoes: number };
/**
 * Acumulado por atleta no período (só a sessão inteira, sem blocos). Distâncias, sprints e esforços somam;
 * velocidade máxima é a maior do período. (No Guarani a velocidade máxima também era somada, o que não tem
 * leitura física: aqui fica o pico.) Ordena pela distância, como lá.
 */
export function acumular(linhas: (LinhaAcum & { sessao_id: string })[]): Acumulado[] {
  const por = new Map<number, Acumulado & { _s: Set<string> }>();
  for (const l of linhas) {
    let a = por.get(l.atleta_id);
    if (!a) { a = { atleta_id: l.atleta_id, nome: l.nome, posicao: l.posicao, distancia: 0, hsr: 0, sprint: 0, n_sprints: 0, aceleracoes: 0, desaceleracoes: 0, vel_max: 0, sessoes: 0, _s: new Set() }; por.set(l.atleta_id, a); }
    for (const m of METRICAS) {
      const v = Number(l[m.chave]) || 0;
      a[m.chave] = m.chave === "vel_max" ? Math.max(a.vel_max, v) : Math.round((a[m.chave] + v) * 10) / 10;
    }
    a._s.add(l.sessao_id);
  }
  return [...por.values()].map(({ _s, ...a }) => ({ ...a, sessoes: _s.size })).sort((x, y) => y.distancia - x.distancia || x.nome.localeCompare(y.nome, "pt-BR"));
}

/** Os N maiores de cada métrica numa sessão (página de destaques do Guarani). */
export function destaques<T extends Record<Metrica, number> & { nome: string }>(linhas: T[], n = 5) {
  return METRICAS.map((m) => ({ ...m, top: [...linhas].filter((l) => Number(l[m.chave]) > 0).sort((a, b) => Number(b[m.chave]) - Number(a[m.chave])).slice(0, n) }));
}

// ---------------------------------------------------------------- bem-estar e PSE

export type PreTreino = { sono: number | null; horas_sono: number | null; recuperacao: number | null; urina: number | null; dor: number | null };
/**
 * Nota de bem-estar (0 a 1), igual ao calcWellness do Guarani: média de sono/10, horas (até 9)/9,
 * recuperação/10, 1 - urina/8 e 1 - dor/10. Campo vazio conta como 0, como lá.
 */
export function notaBemEstar(p: PreTreino): number {
  const sono = p.sono ?? 0, horas = p.horas_sono ?? 0, rec = p.recuperacao ?? 0, urina = p.urina ?? 0, dor = p.dor ?? 0;
  const s = [sono / 10, Math.min(horas, 9) / 9, rec / 10, 1 - urina / 8, 1 - dor / 10];
  return Math.round((s.reduce((a, b) => a + b, 0) / s.length) * 1000) / 1000;
}
export type Faixa = "apto" | "atencao" | "critico";
export const FAIXAS: Record<Faixa, string> = { apto: "Apto", atencao: "Atenção", critico: "Crítico" };
/** Faixas do Guarani: ≥ 0,70 apto; ≥ 0,45 atenção; abaixo, crítico. Recuperação abaixo de 7 também pede atenção. */
export function faixaBemEstar(nota: number, recuperacao?: number | null): Faixa {
  if (nota < 0.45) return "critico";
  if (nota < 0.7 || (recuperacao != null && recuperacao > 0 && recuperacao < 7)) return "atencao";
  return "apto";
}
/** Carga interna da sessão (método de Foster): PSE x duração em minutos, em unidades arbitrárias. */
export const cargaInterna = (pse: number | null, duracao: number | null) => (pse != null && duracao ? Math.round(pse * duracao) : null);

/**
 * Planilha do formulário de bem-estar (mesmo modelo do Google Forms do Guarani, exportado em CSV):
 * pré-treino tem a coluna "Atletas" e as perguntas de sono e urina; pós-treino tem "Atleta" e a PSE.
 */
export type RespostaPlanilha = {
  nome: string; data: string; momento: "pre" | "pos";
  sono: number | null; horas_sono: number | null; recuperacao: number | null; urina: number | null; dor: number | null;
  dor_local: string | null; gastro: string | null; peso: number | null; pse: number | null;
};
const P = {
  carimbo: "Carimbo de data/hora", sono: "Como foi a qualidade do seu sono?", horas: "Quantas horas você dormiu na última noite?",
  rec: "Como você classifica sua recuperação?", urina: "Qual a coloração da sua urina?", grad: "QUal a graduação da sua dor",
  dor: "Está sentindo alguma dor localizada?", local: "Local da Dor", peso: "Peso (kg)", pse: "Qual sua percepção de esforço pós-treino ?",
};
const ate = (v: number | null, max: number) => (v == null ? null : Math.min(Math.max(v, 0), max));
export function lerPlanilhaBemEstar(texto: string): { momento: "pre" | "pos"; respostas: RespostaPlanilha[]; ignoradas: number } | { erro: string } {
  const linhas = texto.replace(/^﻿/, "").replace(/\r\n?/g, "\n").trim().split("\n");
  if (linhas.length < 2) return { erro: "Planilha vazia." };
  const h = camposCsv(linhas[0]).map((x) => x.trim());
  const col = (nome: string) => h.findIndex((x) => x.toLowerCase().replace(/\s+/g, " ") === nome.toLowerCase().replace(/\s+/g, " "));
  const iNomePre = col("Atletas"), iNomePos = col("Atleta"), iCarimbo = col(P.carimbo);
  if (iCarimbo < 0 || (iNomePre < 0 && iNomePos < 0)) return { erro: "Formato não reconhecido: a planilha precisa das colunas Carimbo de data/hora e Atletas (pré-treino) ou Atleta (pós-treino)." };
  const momento: "pre" | "pos" = col(P.pse) >= 0 && iNomePre < 0 ? "pos" : "pre";
  const iNome = momento === "pre" ? iNomePre : iNomePos;
  const iGastro = h.findIndex((x) => x.startsWith("Apresenta ou apresentou no dia anterior algum sintoma gastrointestinal"));
  const n = (v: string | undefined) => (v == null || v.trim() === "" || !Number.isFinite(numero(v)) || !/\d/.test(v) ? null : numero(v));
  const respostas: RespostaPlanilha[] = [];
  let ignoradas = 0;
  for (const l of linhas.slice(1)) {
    const v = camposCsv(l);
    const g = (i: number) => (i >= 0 ? v[i] : undefined);
    const m = String(g(iCarimbo) ?? "").match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    const nome = String(g(iNome) ?? "").trim();
    if (!m || !nome) { if (v.some((x) => x)) ignoradas++; continue; }
    const data = `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
    const urina = n(g(col(P.urina)));
    respostas.push({
      nome, data, momento,
      sono: ate(n(g(col(P.sono))), 10), horas_sono: ate(n(g(col(P.horas))), 24), recuperacao: ate(n(g(col(P.rec))), 10),
      urina: urina == null ? null : Math.min(Math.max(Math.round(urina), 1), 8),
      dor: ate(n(g(col(P.grad))) ?? n(g(col(P.dor))), 10),
      dor_local: (g(col(P.local)) || "").trim().slice(0, 120) || null,
      gastro: (g(iGastro) || "").trim().slice(0, 200) || null,
      peso: (() => { const p = n(g(col(P.peso))); return p != null && p >= 30 && p <= 200 ? p : null; })(),
      pse: momento === "pos" ? ate(n(g(col(P.pse))), 10) : null,
    });
  }
  return { momento, respostas, ignoradas };
}
