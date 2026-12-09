import type { PosGroup } from "./wyscout";

/**
 * Catálogo de métricas do scouting. Mesma régua para todo cliente: frequência (por 90) e
 * eficiência (%) lidas juntas, e eficiência só conta com um mínimo de tentativas.
 */
export type MetricType = "total" | "per90" | "percent" | "index";
export type Metric = {
  key: string;
  label: string;
  short: string;
  type: MetricType;
  higherIsBetter: boolean;
  decimals: number;
  /** Para percentuais: chave do total de tentativas e mínimo para entrar no ranking. */
  attempts?: { key: string; min: number; label: string };
};

const m = (key: string, label: string, type: MetricType, o: Partial<Pick<Metric, "short" | "higherIsBetter" | "decimals" | "attempts">> = {}): Metric => ({
  key, label, type, short: o.short ?? label.replace("/90", ""), higherIsBetter: o.higherIsBetter ?? true,
  decimals: o.decimals ?? (type === "total" ? 0 : type === "percent" ? 1 : 2), attempts: o.attempts,
});
const att = (key: string, min: number, label: string) => ({ key, min, label });

export const METRIC_GROUPS: { id: string; label: string; metrics: Metric[] }[] = [
  { id: "producao", label: "Produção ofensiva", metrics: [
    m("gols", "Gols", "total"), m("gols_90", "Gols/90", "per90"), m("gols_sem_penalti_90", "Gols sem pênalti/90", "per90", { short: "Gols s/ pên." }),
    m("xg", "xG", "total", { decimals: 2 }), m("xg_90", "xG/90", "per90"), m("assistencias", "Assistências", "total"),
    m("assistencias_90", "Assistências/90", "per90"), m("xa", "xA", "total", { decimals: 2 }), m("xa_90", "xA/90", "per90"),
    m("acoes_atacantes_sucesso_90", "Ações ofensivas com sucesso/90", "per90", { short: "Ações ofensivas" }), m("gols_menos_xg", "Gols menos xG", "index"),
  ] },
  { id: "finalizacao", label: "Finalização", metrics: [
    m("remates_90", "Chutes/90", "per90"), m("remates_golo_pct", "Chutes no alvo", "percent", { attempts: att("remates", 10, "chutes") }),
    m("conversao_gols_pct", "Conversão em gol", "percent", { attempts: att("remates", 10, "chutes") }),
    m("gols_cabeca_90", "Gols de cabeça/90", "per90"), m("toques_area_90", "Toques na área/90", "per90"),
  ] },
  { id: "criacao", label: "Criação e progressão", metrics: [
    m("assist_remate_90", "Passes para finalização/90", "per90", { short: "Passes p/ finalização" }), m("passes_chave_90", "Passes-chave/90", "per90"),
    m("passes_inteligentes_90", "Passes inteligentes/90", "per90"), m("passes_inteligentes_pct", "Acerto em passes inteligentes", "percent", { attempts: att("passes_inteligentes", 8, "passes inteligentes") }),
    m("passes_prog_90", "Passes progressivos/90", "per90", { short: "Passes progressivos" }), m("passes_prog_pct", "Acerto em passes progressivos", "percent", { attempts: att("passes_prog", 25, "passes progressivos") }),
    m("passes_tercofinal_90", "Passes para o terço final/90", "per90", { short: "Passes p/ terço final" }), m("passes_tercofinal_pct", "Acerto no terço final", "percent", { attempts: att("passes_tercofinal", 20, "passes p/ terço final") }),
    m("passes_area_90", "Passes para a área/90", "per90"), m("passes_area_pct", "Acerto em passes para a área", "percent", { attempts: att("passes_area", 12, "passes p/ área") }),
    m("passes_profundidade_90", "Passes em profundidade/90", "per90"), m("passes_profundidade_pct", "Acerto em profundidade", "percent", { attempts: att("passes_profundidade", 6, "passes em profundidade") }),
    m("segundas_assistencias_90", "Segundas assistências/90", "per90"),
  ] },
  { id: "distribuicao", label: "Distribuição", metrics: [
    m("passes_90", "Passes/90", "per90"), m("passes_pct", "Acerto de passe", "percent", { attempts: att("passes", 100, "passes") }),
    m("passes_frente_90", "Passes para frente/90", "per90"), m("passes_frente_pct", "Acerto para frente", "percent", { attempts: att("passes_frente", 50, "passes para frente") }),
    m("passes_longos_90", "Passes longos/90", "per90"), m("passes_longos_pct", "Acerto em passes longos", "percent", { attempts: att("passes_longos", 20, "passes longos") }),
    m("passes_recebidos_90", "Passes recebidos/90", "per90"), m("passes_curtos_90", "Passes curtos e médios/90", "per90"),
    m("rececoes_profundidade_90", "Recepções em profundidade/90", "per90"),
  ] },
  { id: "um_contra_um", label: "1x1 e condução", metrics: [
    m("dribles_90", "Dribles/90", "per90"), m("dribles_pct", "Dribles certos", "percent", { attempts: att("dribles", 15, "dribles") }),
    m("duelos_of_90", "Duelos ofensivos/90", "per90"), m("duelos_of_pct", "Duelos ofensivos ganhos", "percent", { attempts: att("duelos_of", 20, "duelos ofensivos") }),
    m("corridas_progressivas_90", "Conduções progressivas/90", "per90", { short: "Conduções progressivas" }), m("aceleracoes_90", "Acelerações/90", "per90"),
    m("faltas_sofridas_90", "Faltas sofridas/90", "per90"), m("cruzamentos_90", "Cruzamentos/90", "per90"),
    m("cruzamentos_pct", "Cruzamentos certos", "percent", { attempts: att("cruzamentos", 15, "cruzamentos") }),
  ] },
  { id: "defesa", label: "Defesa e recuperação", metrics: [
    m("acoes_def_sucesso_90", "Ações defensivas com sucesso/90", "per90", { short: "Ações defensivas" }),
    m("duelos_def_90", "Duelos defensivos/90", "per90"), m("duelos_def_pct", "Duelos defensivos ganhos", "percent", { attempts: att("duelos_def", 20, "duelos defensivos") }),
    m("duelos_aereos_90", "Duelos aéreos/90", "per90"), m("duelos_aereos_pct", "Duelos aéreos ganhos", "percent", { attempts: att("duelos_aereos", 20, "duelos aéreos") }),
    m("intercecoes_90", "Interceptações/90", "per90"), m("intercecoes_padj", "Interceptações ajust. à posse", "index"),
    m("cortes_90", "Desarmes/90", "per90"), m("remates_intercetados_90", "Chutes bloqueados/90", "per90"),
    m("duelos_90", "Duelos/90", "per90"), m("duelos_pct", "Duelos ganhos", "percent", { attempts: att("duelos", 30, "duelos") }),
  ] },
  { id: "goleiros", label: "Goleiros", metrics: [
    m("defesas_pct", "Defesas", "percent", { attempts: att("remates_sofridos", 15, "chutes sofridos") }),
    m("gols_prevenidos_90", "Gols evitados/90", "per90"), m("gols_prevenidos", "Gols evitados", "total", { decimals: 2 }),
    m("gols_sofridos_90", "Gols sofridos/90", "per90", { higherIsBetter: false }), m("xga_90", "xG contra/90", "per90", { higherIsBetter: false }),
    m("clean_sheets_pct", "Jogos sem sofrer gol", "percent"), m("saidas_90", "Saídas/90", "per90"),
    m("passes_tras_recebidos_gk_90", "Recuos recebidos pelo goleiro/90", "per90"),
  ] },
  { id: "disciplina", label: "Disciplina e bola parada", metrics: [
    m("faltas_90", "Faltas cometidas/90", "per90", { higherIsBetter: false }), m("amarelos_90", "Amarelos/90", "per90", { higherIsBetter: false }),
    m("cantos_90", "Escanteios/90", "per90"), m("livres_diretos_90", "Faltas diretas/90", "per90"),
  ] },
];

export const METRICS: Record<string, Metric> = Object.fromEntries(METRIC_GROUPS.flatMap((g) => g.metrics.map((x) => [x.key, x])));
export const metricOf = (k: string): Metric | null => METRICS[k] ?? null;

/** Perfil de cada posição: métricas do radar e métrica padrão do ranking. */
export const POSITION_PROFILE: Record<PosGroup, { radar: string[]; ranking: string }> = {
  GK: { radar: ["defesas_pct", "gols_prevenidos_90", "gols_sofridos_90", "clean_sheets_pct", "saidas_90", "passes_longos_pct"], ranking: "gols_prevenidos_90" },
  CB: { radar: ["duelos_def_pct", "duelos_aereos_pct", "acoes_def_sucesso_90", "intercecoes_90", "passes_prog_90", "passes_pct"], ranking: "duelos_def_pct" },
  FB: { radar: ["duelos_def_pct", "intercecoes_90", "passes_prog_90", "cruzamentos_90", "corridas_progressivas_90", "xa_90"], ranking: "passes_prog_90" },
  DM: { radar: ["acoes_def_sucesso_90", "intercecoes_90", "duelos_def_pct", "passes_prog_90", "passes_pct", "passes_frente_90"], ranking: "passes_prog_90" },
  AM: { radar: ["assist_remate_90", "passes_chave_90", "xa_90", "passes_prog_90", "dribles_90", "xg_90"], ranking: "assist_remate_90" },
  WG: { radar: ["gols_90", "xa_90", "dribles_90", "dribles_pct", "passes_chave_90", "corridas_progressivas_90"], ranking: "xa_90" },
  ST: { radar: ["gols_90", "xg_90", "remates_90", "remates_golo_pct", "toques_area_90", "duelos_aereos_pct"], ranking: "xg_90" },
};

export function fmtMetric(metric: Metric | null, v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "-";
  const d = metric?.decimals ?? 2;
  const s = v.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });
  return metric?.type === "percent" ? `${s}%` : s;
}
