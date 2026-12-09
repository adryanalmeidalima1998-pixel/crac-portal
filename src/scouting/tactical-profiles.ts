import type { PosGroup } from "./wyscout";
import { metricOf } from "./metrics";
import { attemptsOk, percentile } from "./stats";

const MIN_COVERAGE = .6;
const MIN_CORE_COVERAGE = .5;
type Dimension = { label: string; weight: number; keys: string[] };
type TacticalProfile = { label: string; description: string; dimensions: Dimension[] };

const dimension = (label: string, weight: number, ...keys: string[]): Dimension => ({ label, weight, keys });
const profile = (label: string, description: string, ...dimensions: Dimension[]): TacticalProfile => ({
  label, description, dimensions,
});

/** O primeiro bloco de cada perfil representa a evidência central da função. */
export const TACTICAL_PROFILES: Record<PosGroup, TacticalProfile[]> = {
  GK: [
    profile("Defensor da meta", "Protege o gol com defesas e gols evitados, com contexto de proteção da meta.",
      dimension("Defesa de finalizações", 70, "defesas_pct", "gols_prevenidos_90"),
      dimension("Proteção da meta", 30, "gols_sofridos_90", "clean_sheets_pct")),
    profile("Controle da área", "Atua nas bolas que exigem sair do gol e protege a meta quando é acionado.",
      dimension("Saídas do gol", 55, "saidas_90"),
      dimension("Defesa da meta", 30, "defesas_pct", "gols_prevenidos_90"),
      dimension("Jogo aéreo", 15, "duelos_aereos_pct")),
    profile("Saída sob construção", "Participa da circulação com passe e encontra o jogo direto com precisão.",
      dimension("Circulação", 55, "passes_90", "passes_pct", "passes_tras_recebidos_gk_90"),
      dimension("Distribuição vertical", 45, "passes_frente_pct", "passes_longos_pct")),
  ],
  CB: [
    profile("Defesa da área", "Defende o espaço próximo ao gol com bloqueios, jogo aéreo e desarmes.",
      dimension("Proteção da área", 55, "remates_intercetados_90", "duelos_aereos_pct"),
      dimension("Defesa no chão", 45, "cortes_90", "duelos_def_pct")),
    profile("Antecipador", "Interrompe ataques antes que a jogada se consolide e sustenta eficiência nos duelos.",
      dimension("Leitura e antecipação", 60, "intercecoes_90", "intercecoes_padj"),
      dimension("Defesa do confronto", 40, "duelos_def_pct", "faltas_90")),
    profile("Primeira construção", "Encontra passes que quebram linhas e dá continuidade à saída desde trás.",
      dimension("Progressão por passe", 55, "passes_prog_90", "passes_prog_pct"),
      dimension("Variação e segurança", 35, "passes_longos_pct", "passes_frente_pct"),
      dimension("Defesa de base", 10, "duelos_def_pct")),
    profile("Condutor de saída", "Avança com bola para atrair a pressão e dá sequência por passe.",
      dimension("Progressão com bola", 60, "corridas_progressivas_90", "dribles_pct"),
      dimension("Continuidade", 40, "passes_prog_pct", "passes_tercofinal_90")),
  ],
  FB: [
    profile("Amplitude e cruzamento", "Ocupa o corredor e produz entregas para a área a partir dos lados.",
      dimension("Cruzamento", 55, "cruzamentos_90", "cruzamentos_pct"),
      dimension("Chegada e criação", 30, "toques_area_90", "xa_90"),
      dimension("Progressão", 15, "corridas_progressivas_90")),
    profile("Apoio por dentro", "Participa da circulação e progride por passe para conectar a saída ao terço final.",
      dimension("Progressão por passe", 55, "passes_prog_pct", "passes_tercofinal_90"),
      dimension("Apoio à circulação", 30, "passes_recebidos_90", "passes_pct"),
      dimension("Recuperação", 15, "intercecoes_90")),
    profile("Proteção do corredor", "Sustenta a defesa do lado com duelos, interceptações e disciplina.",
      dimension("Defesa do confronto", 55, "duelos_def_pct", "duelos_def_90"),
      dimension("Antecipação", 30, "intercecoes_90", "cortes_90"),
      dimension("Disciplina", 15, "faltas_90")),
  ],
  DM: [
    profile("Proteção da frente da zaga", "Fecha linhas de passe, recupera a bola e evita faltas em zonas sensíveis.",
      dimension("Interrupção por antecipação", 55, "intercecoes_90", "intercecoes_padj"),
      dimension("Duelos e disciplina", 45, "duelos_def_pct", "faltas_90")),
    profile("Organizador da saída", "Dá opção para receber e conduz a circulação por passes progressivos e mudanças de direção.",
      dimension("Progressão por passe", 55, "passes_prog_90", "passes_prog_pct"),
      dimension("Apoio e variação", 45, "passes_recebidos_90", "passes_longos_pct", "passes_pct")),
    profile("Área a área", "Conecta recuperação e chegada, com progressão em condução e presença ofensiva.",
      dimension("Progressão e chegada", 45, "corridas_progressivas_90", "toques_area_90"),
      dimension("Participação defensiva", 35, "duelos_def_pct", "intercecoes_90"),
      dimension("Continuidade ofensiva", 20, "passes_tercofinal_pct")),
    profile("Apoio e circulação", "Mantém a posse em movimento e dá continuidade às conexões no meio.",
      dimension("Recepção e apoio", 60, "passes_recebidos_90", "passes_curtos_90", "passes_pct"),
      dimension("Continuidade vertical", 40, "passes_frente_pct", "passes_tercofinal_pct")),
  ],
  AM: [
    profile("Último passe", "Cria chances com passes que chegam à finalização e encontram o atacante em zona útil.",
      dimension("Criação de chances", 60, "xa_90", "assist_remate_90", "passes_chave_90"),
      dimension("Acesso à área", 40, "passes_area_90", "passes_profundidade_90")),
    profile("Meia de chegada", "Transforma presença no último terço em finalizações e chances de gol.",
      dimension("Chegada para finalizar", 60, "toques_area_90", "xg_90", "remates_90"),
      dimension("Execução", 40, "remates_golo_pct", "gols_sem_penalti_90")),
    profile("Progressão em condução", "Rompe a pressão com condução e drible e dá sequência em direção à área.",
      dimension("Desequilíbrio com bola", 60, "corridas_progressivas_90", "dribles_90", "dribles_pct"),
      dimension("Continuidade ofensiva", 40, "passes_area_90", "assist_remate_90")),
    profile("Conexão entre setores", "Recebe, circula e acelera o jogo por passe para conectar meio e ataque.",
      dimension("Conexões curtas", 55, "passes_recebidos_90", "passes_curtos_90", "passes_pct"),
      dimension("Progressão", 45, "passes_prog_pct", "passes_tercofinal_90")),
  ],
  WG: [
    profile("Desequilíbrio no 1x1", "Cria vantagem pelo drible e pelo confronto direto contra o defensor.",
      dimension("Drible", 65, "dribles_90", "dribles_pct"),
      dimension("Duelos e progressão", 35, "duelos_of_pct", "corridas_progressivas_90")),
    profile("Ataque às costas", "Recebe em profundidade, progride pelo corredor e chega à área.",
      dimension("Profundidade e progressão", 60, "rececoes_profundidade_90", "corridas_progressivas_90"),
      dimension("Ameaça na área", 40, "toques_area_90", "xg_90")),
    profile("Criação pelo corredor", "Gera chances pelos lados através de cruzamentos e passes para finalização.",
      dimension("Criação de chances", 60, "xa_90", "assist_remate_90"),
      dimension("Entrega pelo lado", 40, "cruzamentos_pct", "passes_area_90")),
    profile("Extremo finalizador", "Sai do corredor para aparecer em zonas de finalização.",
      dimension("Presença e qualidade da chance", 60, "toques_area_90", "xg_90"),
      dimension("Finalização", 40, "gols_sem_penalti_90", "remates_golo_pct")),
  ],
  ST: [
    profile("Presença de área", "Sustenta frequência e ameaça de finalização dentro da área.",
      dimension("Volume e posição de finalização", 65, "toques_area_90", "xg_90", "remates_90"),
      dimension("Execução", 35, "gols_sem_penalti_90", "remates_golo_pct")),
    profile("Referência para apoio", "Oferece um ponto de apoio sob pressão e conecta as chegadas de quem vem de trás.",
      dimension("Disputa de apoios", 50, "duelos_aereos_pct", "duelos_of_pct"),
      dimension("Conexão com companheiros", 50, "passes_recebidos_90", "assist_remate_90", "passes_pct")),
    profile("Ruptura em profundidade", "Ataca as costas da defesa e transforma progressão em presença perto do gol.",
      dimension("Ataque à profundidade", 60, "rececoes_profundidade_90", "corridas_progressivas_90"),
      dimension("Ameaça na área", 40, "xg_90", "toques_area_90")),
    profile("Centroavante associativo", "Sai da referência para receber e criar vantagens para os companheiros.",
      dimension("Apoio e criação", 65, "passes_recebidos_90", "assist_remate_90", "xa_90"),
      dimension("Continuidade técnica", 35, "passes_curtos_90", "passes_pct")),
  ],
};

export function tacticalMetrics(profile: TacticalProfile) {
  return profile.dimensions.flatMap((d) => d.keys.map((key) => ({
    key, weight: d.weight / d.keys.length, core: d === profile.dimensions[0],
  })));
}

export function rankTacticalProfile<T extends { id: string; minutes: number; metrics: Record<string, number> }>(
  players: T[], profile: TacticalProfile, minMinutes: number,
) {
  const selected = players.filter((p) => p.minutes >= minMinutes);
  const weighted = tacticalMetrics(profile);
  const totalWeight = profile.dimensions.reduce((sum, d) => sum + d.weight, 0);
  const coreWeight = profile.dimensions[0].weight;
  const metrics = weighted.flatMap(({ key, weight, core }) => {
    const metric = metricOf(key);
    if (!metric) throw new Error(`Métrica de perfil desconhecida: ${key}`);
    const pool = selected.filter((p) => Number.isFinite(p.metrics[key]) && attemptsOk(metric, p.metrics)).map((p) => p.metrics[key]);
    return pool.length >= 3 ? [{ metric, pool, key, weight, core }] : [];
  });
  const scored = selected.flatMap((p) => {
    let attended = 0;
    let coreAttended = 0;
    let sum = 0;
    const profilePct: Record<string, number> = {};
    for (const { metric, pool, key, weight, core } of metrics) {
      if (!Number.isFinite(p.metrics[key]) || !attemptsOk(metric, p.metrics)) continue;
      const pct = percentile(p.metrics[key], pool, metric.higherIsBetter);
      profilePct[key] = pct;
      attended += weight;
      if (core) coreAttended += weight;
      sum += pct * weight;
    }
    const coverage = attended / totalWeight;
    return coverage + 1e-9 >= MIN_COVERAGE && coreAttended / coreWeight + 1e-9 >= MIN_CORE_COVERAGE ? [{ ...p, profileScore: Math.round(sum / attended * 10) / 10, coverage, profilePct }] : [];
  }).sort((a, b) => b.profileScore - a.profileScore || b.minutes - a.minutes || a.id.localeCompare(b.id));

  const allScores = scored.map((p) => p.profileScore);
  let rank = 1;
  return {
    cohort: selected.length,
    rows: scored.map((p, i) => {
      if (i > 0 && p.profileScore !== scored[i - 1].profileScore) rank = i + 1;
      return { ...p, rank, percentile: allScores.length >= 3 ? percentile(p.profileScore, allScores) : null };
    }),
  };
}
