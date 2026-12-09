/**
 * Export "Search results" do Wyscout (versão em português): coluna original -> chave canônica.
 * Os valores ficam no significado original do fornecedor; só o nome muda.
 */
export type ColType = "text" | "number" | "percent" | "date" | "position" | "foot";
const COLUMNS: [string, ColType, string[]][] = [
  ["nome","text",["Jogador"]],
  ["equipa","text",["Equipa","Equipe"]],
  ["equipa_periodo","text",["Equipa dentro de um período de tempo seleccionado","Equipe dentro de um período de tempo selecionado"]],
  ["posicao","position",["Posição","Posicao"]],
  ["idade","number",["Idade"]],
  ["valor_mercado","number",["Valor de mercado"]],
  ["fim_contrato","date",["Contrato termina"]],
  ["jogos","number",["Partidas jogadas","Jogos disputados"]],
  ["minutos","number",["Minutos jogados:","Minutos jogados"]],
  ["gols","number",["Golos","Gols"]],
  ["xg","number",["Golos esperados","Gols esperados"]],
  ["assistencias","number",["Assistências","Assistencias"]],
  ["xa","number",["Assistências esperadas","Assistencias esperadas"]],
  ["duelos_90","number",["Duelos/90"]],
  ["duelos_pct","percent",["Duelos ganhos, %"]],
  ["naturalidade","text",["Naturalidade"]],
  ["pais","text",["País de nacionalidade","Pais de nacionalidade"]],
  ["pe","foot",["Pé","Pé preferido","Pé dominante","Pe","Preferred foot"]],
  ["altura","number",["Altura"]],
  ["peso","number",["Peso"]],
  ["emprestado","text",["Emprestado"]],
  ["acoes_def_sucesso_90","number",["Ações defensivas com êxito/90","Acções defensivas com êxito/90"]],
  ["duelos_def_90","number",["Duelos defensivos/90"]],
  ["duelos_def_pct","percent",["Duelos defensivos ganhos, %"]],
  ["duelos_aereos_90","number",["Duelos aérios/90","Duelos aéreos/90"]],
  ["duelos_aereos_pct","percent",["Duelos aéreos ganhos, %","Duelos aérios ganhos, %"]],
  ["cortes_90","number",["Cortes/90"]],
  ["cortes_padj","number",["Cortes de carrinho ajust. à posse","Cortes de carrinho ajustados à posse"]],
  ["remates_intercetados_90","number",["Remates intercetados/90","Remates interceptados/90"]],
  ["intercecoes_90","number",["Interseções/90","Interceções/90","Intercepções/90","Interceptações/90"]],
  ["intercecoes_padj","number",["Interceções ajust. à posse","Intercepções ajust. à posse","Interceptações ajust. à posse"]],
  ["faltas_90","number",["Faltas/90"]],
  ["amarelos","number",["Cartões amarelos"]],
  ["amarelos_90","number",["Cartões amarelos/90"]],
  ["vermelhos","number",["Cartões vermelhos"]],
  ["vermelhos_90","number",["Cartões vermelhos/90"]],
  ["acoes_atacantes_sucesso_90","number",["Acções atacantes com sucesso/90","Ações atacantes com sucesso/90"]],
  ["gols_90","number",["Golos/90","Gols/90"]],
  ["gols_sem_penalti","number",["Golos sem ser por penálti","Gols sem ser por pênalti"]],
  ["gols_sem_penalti_90","number",["Golos sem ser por penálti/90","Gols sem ser por pênalti/90"]],
  ["xg_90","number",["Golos esperados/90","Gols esperados/90"]],
  ["gols_cabeca","number",["Golos de cabeça","Gols de cabeça"]],
  ["gols_cabeca_90","number",["Golos de cabeça/90","Gols de cabeça/90"]],
  ["remates","number",["Remate","Remates"]],
  ["remates_90","number",["Remates/90"]],
  ["remates_golo_pct","percent",["Remates à baliza, %","Remates ao gol, %"]],
  ["conversao_gols_pct","percent",["Golos marcados, %","Gols marcados, %"]],
  ["assistencias_90","number",["Assistências/90","Assistencias/90"]],
  ["cruzamentos_90","number",["Cruzamentos/90"]],
  ["cruzamentos_pct","percent",["Cruzamentos certos, %"]],
  ["cruzamentos_esq_90","number",["Cruzamentos do flanco esquerdo/90"]],
  ["cruzamentos_esq_pct","percent",["Cruzamentos precisos do flanco esquerdo, %"]],
  ["cruzamentos_dir_90","number",["Cruzamentos do flanco direito/90"]],
  ["cruzamentos_dir_pct","percent",["Cruzamentos precisos do flanco direito, %"]],
  ["cruzamentos_area_gol_90","number",["Cruzamentos para a área de baliza/90","Cruzamentos para a área de gol/90"]],
  ["dribles_90","number",["Dribles/90"]],
  ["dribles_pct","percent",["Dribles com sucesso, %"]],
  ["duelos_of_90","number",["Duelos ofensivos/90"]],
  ["duelos_of_pct","percent",["Duelos ofensivos ganhos, %"]],
  ["toques_area_90","number",["Toques na área/90"]],
  ["corridas_progressivas_90","number",["Corridas progressivas/90"]],
  ["aceleracoes_90","number",["Acelerações/90","Aceleracoes/90"]],
  ["passes_recebidos_90","number",["Passes recebidos/90"]],
  ["passes_longos_recebidos_90","number",["Passes longos recebidos/90"]],
  ["faltas_sofridas_90","number",["Faltas sofridas/90"]],
  ["passes_90","number",["Passes/90"]],
  ["passes_pct","percent",["Passes certos, %"]],
  ["passes_frente_90","number",["Passes para a frente/90"]],
  ["passes_frente_pct","percent",["Passes para a frente certos, %"]],
  ["passes_tras_90","number",["Passes para trás/90"]],
  ["passes_tras_pct","percent",["Passes para trás certos, %"]],
  ["passes_laterais_90","number",["Passes laterais/90"]],
  ["passes_laterais_pct","percent",["Passes laterais certos, %"]],
  ["passes_curtos_90","number",["Passes curtos / médios /90","Passes curtos/médios/90"]],
  ["passes_curtos_pct","percent",["Passes curtos / médios precisos, %","Passes curtos/médios precisos, %"]],
  ["passes_longos_90","number",["Passes longos/90"]],
  ["passes_longos_pct","percent",["Passes longos certos, %"]],
  ["comprimento_passe_m","number",["Comprimento médio de passes, m"]],
  ["comprimento_passe_longo_m","number",["Comprimento médio de passes longos, m"]],
  ["xa_90","number",["Assistências esperadas/90","Assistencias esperadas/90"]],
  ["assist_remate_90","number",["Assistências para remate/90","Assistencias para remate/90"]],
  ["segundas_assistencias_90","number",["Segundas assistências/90","Segundas assistencias/90"]],
  ["terceiras_assistencias_90","number",["Terceiras assistências/90","Terceiras assistencias/90"]],
  ["passes_inteligentes_90","number",["Passes inteligentes/90"]],
  ["passes_inteligentes_pct","percent",["Passes inteligentes certos, %"]],
  ["passes_chave_90","number",["Passes chave/90","Passes-chave/90"]],
  ["passes_tercofinal_90","number",["Passes para terço final/90"]],
  ["passes_tercofinal_pct","percent",["Passes certos para terço final, %"]],
  ["passes_area_90","number",["Passes para a área de penálti/90","Passes para a área de pênalti/90"]],
  ["passes_area_pct","percent",["Passes precisos para a área de penálti, %","Passes precisos para a área de pênalti, %"]],
  ["passes_profundidade_90","number",["Passes em profundidade/90"]],
  ["passes_profundidade_pct","percent",["Passes em profundidade certos, %"]],
  ["rececoes_profundidade_90","number",["Receção de passes em profundidade/90","Recepção de passes em profundidade/90"]],
  ["cruzamentos_profundidade_recebidos_90","number",["Cruzamentos em profundidade recebidos/90"]],
  ["passes_prog_90","number",["Passes progressivos/90"]],
  ["passes_prog_pct","percent",["Passes progressivos certos, %"]],
  ["gols_sofridos","number",["Golos sofridos","Gols sofridos"]],
  ["gols_sofridos_90","number",["Golos sofridos/90","Gols sofridos/90"]],
  ["remates_sofridos","number",["Remates sofridos"]],
  ["remates_sofridos_90","number",["Remates sofridos/90"]],
  ["clean_sheets","number",["Jogos sem sofrer golos","Jogos sem sofrer gols"]],
  ["defesas_pct","percent",["Defesas, %"]],
  ["xga","number",["Golos sofridos esperados ","Golos sofridos esperados","Gols sofridos esperados"]],
  ["xga_90","number",["Golos sofridos esperados/90","Gols sofridos esperados/90"]],
  ["gols_prevenidos","number",["Golos expectáveis defendidos","Gols esperados defendidos"]],
  ["gols_prevenidos_90","number",["Golos expectáveis defendidos por 90´","Golos expectáveis defendidos por 90","Gols esperados defendidos/90"]],
  ["passes_tras_recebidos_gk_90","number",["Passes para trás recebidos pelo guarda-redes/90","Passes para trás recebidos pelo goleiro/90"]],
  ["saidas_90","number",["Saídas/90","Saidas/90"]],
  ["duelos_aereos_gk_90","number",["Duelos aérios/90_1","Duelos aéreos/90_1"]],
  ["livres_90","number",["Livres/90"]],
  ["livres_diretos_90","number",["Livres directos/90","Livres diretos/90"]],
  ["livres_diretos_alvo_pct","percent",["Pontapés livres directos à baliza, %","Pontapés livres diretos à baliza, %"]],
  ["cantos_90","number",["Cantos/90"]],
  ["penaltis_marcados","number",["Penaltis marcados","Pênaltis marcados"]],
  ["penaltis_conversao_pct","percent",["Conversão de penaltis, %","Conversão de pênaltis, %"]],
]

export function normHeader(v: unknown): string {
  return String(v ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[´’`]/g, "'").replace(/\s+/g, " ").trim().toLowerCase();
}
const INDEX = new Map(COLUMNS.flatMap(([key, type, aliases]) => aliases.map((a) => [normHeader(a), { key, type }] as const)));

export const REQUIRED = [["nome", "Jogador"], ["equipa", "Equipa"], ["posicao", "Posição"], ["minutos", "Minutos jogados"], ["jogos", "Partidas jogadas"]] as const;

export function parseNumber(v: unknown): number | null {
  if (v === null || v === undefined || v === "" || v === "-") return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  let t = String(v).trim().replace(/\s/g, "").replace("%", "");
  if (!t || t === "-") return null;
  if (t.includes(",") && t.includes(".")) t = t.lastIndexOf(",") > t.lastIndexOf(".") ? t.replace(/\./g, "").replace(",", ".") : t.replace(/,/g, "");
  else if (t.includes(",")) t = t.replace(",", ".");
  const n = Number(t.replace(/[^0-9.+-]/g, ""));
  return Number.isFinite(n) ? n : null;
}

function parseDate(v: unknown): string | null {
  if (!v) return null;
  if (v instanceof Date && !Number.isNaN(v.getTime())) return v.toISOString().slice(0, 10);
  if (typeof v === "number" && v > 20000) return new Date(Math.round((v - 25569) * 86400000)).toISOString().slice(0, 10);
  const s = String(v).trim();
  return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null;
}

export function normFoot(v: unknown): "direito" | "esquerdo" | "ambos" | null {
  const s = normHeader(v);
  if (!s) return null;
  if (/(ambi|both|ambos)/.test(s)) return "ambos";
  if (/(esq|left|canhot)/.test(s)) return "esquerdo";
  if (/(dir|right|destr)/.test(s)) return "direito";
  return null;
}

/** Grupos de posição do Wyscout usados para comparar atletas da mesma função. */
export const POS_GROUPS = {
  GK: { label: "Goleiros", short: "GOL", positions: ["GK"] },
  CB: { label: "Zagueiros", short: "ZAG", positions: ["CB", "LCB", "RCB"] },
  FB: { label: "Laterais", short: "LAT", positions: ["LB", "RB", "LWB", "RWB"] },
  DM: { label: "Volantes", short: "VOL", positions: ["DMF", "LDMF", "RDMF", "CDM", "LCDM", "RCDM", "LDM", "RDM", "LCM", "RCM", "CMF", "LCMF", "RCMF"] },
  AM: { label: "Meias", short: "MEI", positions: ["AMF", "CAM", "LCAM", "RCAM", "LM", "RM", "LMF", "RMF"] },
  WG: { label: "Extremos", short: "EXT", positions: ["LW", "RW", "LWF", "RWF", "LAM", "RAM", "LAMF", "RAMF"] },
  ST: { label: "Atacantes", short: "ATA", positions: ["CF", "LCF", "RCF", "SS"] },
} as const;
export type PosGroup = keyof typeof POS_GROUPS;
export const POS_GROUP_KEYS = Object.keys(POS_GROUPS) as PosGroup[];
export function isPosGroup(v: unknown): v is PosGroup { return typeof v === "string" && v in POS_GROUPS; }

export function normPositions(v: unknown): string {
  return String(v ?? "").split(",").map((s) => s.trim().toUpperCase()).filter(Boolean).join(", ");
}
export function posGroupOf(positions: string): PosGroup | null {
  for (const p of positions.split(",").map((s) => s.trim()).filter(Boolean)) {
    const g = POS_GROUP_KEYS.find((k) => (POS_GROUPS[k].positions as readonly string[]).includes(p));
    if (g) return g;
  }
  return null;
}

/** Identidade estável do atleta entre coletas: nome sem acento + ano de nascimento aproximado. */
export function playerKey(name: string, birthYear: number | null): string {
  const n = normHeader(name).replace(/[^a-z0-9 ]/g, "").replace(/\s+/g, "-");
  return `${n}:${birthYear ?? "x"}`;
}

export type ParsedPlayer = {
  key: string; name: string; team: string; teamPeriod: string | null; positions: string; posGroup: PosGroup | null;
  age: number | null; birthYear: number | null; marketValue: number | null; contractEnd: string | null;
  matches: number; minutes: number; foot: string | null; height: number | null; weight: number | null;
  nationality: string | null; birthCountry: string | null; onLoan: boolean | null; metrics: Record<string, number>;
};

const BASE_KEYS = new Set(["nome", "equipa", "equipa_periodo", "posicao", "idade", "valor_mercado", "fim_contrato", "jogos", "minutos", "naturalidade", "pais", "pe", "altura", "peso", "emprestado"]);

/**
 * Converte a planilha (primeira linha = cabeçalho) em atletas.
 * "Duelos aérios/90" aparece duas vezes no export: a segunda é a de goleiro.
 */
export function parseSheet(rows: unknown[][], seasonYear: number): { players: ParsedPlayer[]; recognized: number; unknown: string[]; missing: string[]; skipped: number } {
  const header = rows[0] ?? [];
  const seen = new Map<string, number>();
  const map = header.map((h) => {
    const n = normHeader(h);
    const count = seen.get(n) ?? 0;
    seen.set(n, count + 1);
    if (n === normHeader("Duelos aérios/90") && count > 0) return { key: "duelos_aereos_gk_90", type: "number" as ColType };
    return INDEX.get(n) ?? null;
  });
  const keys = new Set(map.filter(Boolean).map((m) => m!.key));
  const missing = REQUIRED.filter(([k]) => !keys.has(k)).map(([, label]) => label);
  const unknown = header.filter((_, i) => !map[i] && String(header[i] ?? "").trim()).map(String);
  const players: ParsedPlayer[] = [];
  let skipped = 0;
  for (const row of rows.slice(1)) {
    const raw: Record<string, unknown> = {};
    map.forEach((m, i) => { if (m && row[i] !== null && row[i] !== undefined && row[i] !== "") raw[m.key] = row[i]; });
    const name = String(raw.nome ?? "").trim();
    const team = String(raw.equipa ?? "").trim();
    const minutes = parseNumber(raw.minutos) ?? 0;
    if (!name || !team || minutes <= 0) { skipped++; continue; }
    const metrics: Record<string, number> = {};
    for (const [i, m] of map.entries()) {
      if (!m || BASE_KEYS.has(m.key) || m.type === "text") continue;
      const v = row[i];
      const n = parseNumber(v);
      if (n === null) continue;
      metrics[m.key] = n; // percentuais do Wyscout já vêm de 0 a 100
    }
    const age = parseNumber(raw.idade);
    const birthYear = age !== null ? seasonYear - Math.round(age) : null;
    const positions = normPositions(raw.posicao);
    const loan = normHeader(raw.emprestado);
    players.push({
      key: playerKey(name, birthYear), name, team, teamPeriod: raw.equipa_periodo ? String(raw.equipa_periodo).trim() : null,
      positions, posGroup: posGroupOf(positions), age: age !== null ? Math.round(age) : null, birthYear,
      marketValue: parseNumber(raw.valor_mercado), contractEnd: parseDate(raw.fim_contrato),
      matches: Math.round(parseNumber(raw.jogos) ?? 0), minutes: Math.round(minutes), foot: normFoot(raw.pe),
      height: parseNumber(raw.altura) ? Math.round(parseNumber(raw.altura)!) : null, weight: parseNumber(raw.peso) ? Math.round(parseNumber(raw.peso)!) : null,
      nationality: raw.pais ? String(raw.pais).trim() : null, birthCountry: raw.naturalidade ? String(raw.naturalidade).trim() : null,
      onLoan: loan ? loan === "sim" || loan === "yes" : null, metrics: withDerived(metrics, Math.round(minutes), Math.round(parseNumber(raw.jogos) ?? 0)),
    });
  }
  return { players, recognized: map.filter(Boolean).length, unknown, missing, skipped };
}

/** Métricas derivadas usadas nos rankings (tentativas absolutas e por 90 quando o export não traz). */
function withDerived(m: Record<string, number>, minutes: number, matches: number): Record<string, number> {
  const out = { ...m };
  const r = (v: number, d = 2) => Math.round(v * 10 ** d) / 10 ** d;
  if (minutes > 0) {
    for (const [tot, p90] of [["gols", "gols_90"], ["xg", "xg_90"], ["assistencias", "assistencias_90"], ["xa", "xa_90"]] as const) {
      if (out[p90] === undefined && out[tot] !== undefined) out[p90] = r((out[tot] * 90) / minutes, 3);
    }
    for (const k of ["duelos", "duelos_def", "duelos_aereos", "cruzamentos", "dribles", "duelos_of", "passes", "passes_frente", "passes_longos", "passes_inteligentes", "passes_tercofinal", "passes_area", "passes_profundidade", "passes_prog", "remates"]) {
      const v = out[`${k}_90`];
      if (v !== undefined && out[k] === undefined) out[k] = r((v * minutes) / 90, 1);
    }
  }
  if (out.gols !== undefined && out.xg !== undefined) out.gols_menos_xg = r(out.gols - out.xg);
  if (matches > 0 && out.clean_sheets !== undefined) out.clean_sheets_pct = r((out.clean_sheets * 100) / matches, 1);
  return out;
}
