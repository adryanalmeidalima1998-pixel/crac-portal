"""
Conhecimento de futebol codificado: quais métricas descrevem cada posição e quais arquétipos
procuramos. Os clusters saem dos dados (não supervisionado); os nomes saem destes modelos.
Todas as features são percentis 0..100 dentro de liga + posição, então ligas diferentes
ficam comparáveis sem nova normalização.
"""

from dataclasses import dataclass


@dataclass(frozen=True)
class Archetype:
    name: str
    # métrica -> peso (1 = característica central, 0.5 = complementar)
    signature: dict[str, float]


@dataclass(frozen=True)
class PositionProfile:
    label: str
    features: tuple[str, ...]
    archetypes: tuple[Archetype, ...]


PROFILES: dict[str, PositionProfile] = {
    "GK": PositionProfile(
        "Goleiros",
        ("defesas_pct", "gols_prevenidos_90", "gols_sofridos_90", "saidas_90", "passes_longos_90", "passes_longos_pct", "passes_90", "passes_pct"),
        (
            Archetype("Goleiro de defesa", {"defesas_pct": 1, "gols_prevenidos_90": 1, "gols_sofridos_90": 0.5}),
            Archetype("Goleiro construtor", {"passes_90": 1, "passes_pct": 1, "passes_longos_pct": 0.5}),
            Archetype("Goleiro de saídas", {"saidas_90": 1, "passes_longos_90": 0.5}),
        ),
    ),
    "CB": PositionProfile(
        "Zagueiros",
        ("duelos_def_90", "duelos_def_pct", "duelos_aereos_90", "duelos_aereos_pct", "intercecoes_90", "cortes_90", "acoes_def_sucesso_90", "passes_90", "passes_pct", "passes_prog_90", "passes_longos_90", "passes_longos_pct", "corridas_progressivas_90"),
        (
            Archetype("Zagueiro construtor", {"passes_prog_90": 1, "passes_90": 1, "passes_pct": 0.5, "passes_longos_pct": 0.5}),
            Archetype("Zagueiro de duelo", {"duelos_def_90": 1, "duelos_def_pct": 1, "acoes_def_sucesso_90": 0.5, "cortes_90": 0.5}),
            Archetype("Zagueiro aéreo", {"duelos_aereos_90": 1, "duelos_aereos_pct": 1}),
            Archetype("Zagueiro de antecipação", {"intercecoes_90": 1, "acoes_def_sucesso_90": 0.5}),
            Archetype("Zagueiro condutor", {"corridas_progressivas_90": 1, "passes_prog_90": 0.5}),
        ),
    ),
    "FB": PositionProfile(
        "Laterais",
        ("cruzamentos_90", "cruzamentos_pct", "xa_90", "passes_area_90", "toques_area_90", "dribles_90", "corridas_progressivas_90", "passes_prog_90", "passes_90", "duelos_def_90", "duelos_def_pct", "intercecoes_90", "acoes_def_sucesso_90"),
        (
            Archetype("Lateral de apoio", {"cruzamentos_90": 1, "xa_90": 1, "passes_area_90": 0.5, "toques_area_90": 0.5}),
            Archetype("Lateral defensivo", {"duelos_def_90": 1, "duelos_def_pct": 1, "intercecoes_90": 0.5, "acoes_def_sucesso_90": 0.5}),
            Archetype("Lateral construtor", {"passes_90": 1, "passes_prog_90": 1}),
            Archetype("Lateral condutor", {"corridas_progressivas_90": 1, "dribles_90": 1}),
        ),
    ),
    "DM": PositionProfile(
        "Volantes",
        ("acoes_def_sucesso_90", "duelos_def_90", "duelos_def_pct", "intercecoes_90", "duelos_aereos_pct", "passes_90", "passes_pct", "passes_prog_90", "passes_longos_90", "passes_frente_90", "corridas_progressivas_90", "toques_area_90", "xg_90", "passes_chave_90"),
        (
            Archetype("Volante destruidor", {"acoes_def_sucesso_90": 1, "duelos_def_90": 1, "intercecoes_90": 1, "duelos_def_pct": 0.5}),
            Archetype("Volante organizador", {"passes_90": 1, "passes_pct": 1, "passes_prog_90": 0.5, "passes_longos_90": 0.5}),
            Archetype("Meio-campo box-to-box", {"corridas_progressivas_90": 1, "toques_area_90": 1, "xg_90": 0.5}),
            Archetype("Volante de chegada criativa", {"passes_chave_90": 1, "passes_frente_90": 0.5, "passes_prog_90": 0.5}),
        ),
    ),
    "AM": PositionProfile(
        "Meias",
        ("passes_chave_90", "xa_90", "assist_remate_90", "passes_inteligentes_90", "passes_area_90", "xg_90", "remates_90", "toques_area_90", "dribles_90", "dribles_pct", "corridas_progressivas_90", "passes_90", "passes_pct", "acoes_def_sucesso_90"),
        (
            Archetype("Meia criador", {"passes_chave_90": 1, "xa_90": 1, "assist_remate_90": 1, "passes_inteligentes_90": 0.5}),
            Archetype("Meia finalizador", {"xg_90": 1, "remates_90": 1, "toques_area_90": 0.5}),
            Archetype("Meia condutor", {"dribles_90": 1, "corridas_progressivas_90": 1, "dribles_pct": 0.5}),
            Archetype("Meia de circulação", {"passes_90": 1, "passes_pct": 1, "acoes_def_sucesso_90": 0.5}),
        ),
    ),
    "WG": PositionProfile(
        "Extremos",
        ("dribles_90", "dribles_pct", "duelos_of_90", "corridas_progressivas_90", "aceleracoes_90", "xa_90", "passes_chave_90", "cruzamentos_90", "passes_area_90", "xg_90", "remates_90", "toques_area_90", "gols_sem_penalti_90"),
        (
            Archetype("Extremo driblador", {"dribles_90": 1, "duelos_of_90": 1, "dribles_pct": 0.5}),
            Archetype("Extremo criador", {"xa_90": 1, "passes_chave_90": 1, "cruzamentos_90": 0.5, "passes_area_90": 0.5}),
            Archetype("Extremo finalizador", {"xg_90": 1, "remates_90": 1, "toques_area_90": 0.5, "gols_sem_penalti_90": 0.5}),
            Archetype("Extremo vertical", {"corridas_progressivas_90": 1, "aceleracoes_90": 1}),
        ),
    ),
    "ST": PositionProfile(
        "Atacantes",
        ("gols_sem_penalti_90", "xg_90", "remates_90", "remates_golo_pct", "toques_area_90", "duelos_aereos_90", "duelos_aereos_pct", "duelos_of_90", "passes_recebidos_90", "assist_remate_90", "xa_90", "dribles_90", "corridas_progressivas_90"),
        (
            Archetype("Centroavante de área", {"xg_90": 1, "toques_area_90": 1, "gols_sem_penalti_90": 1, "remates_90": 0.5}),
            Archetype("Centroavante pivô", {"duelos_aereos_90": 1, "duelos_of_90": 1, "passes_recebidos_90": 0.5, "duelos_aereos_pct": 0.5}),
            Archetype("Atacante associativo", {"assist_remate_90": 1, "xa_90": 1, "passes_recebidos_90": 0.5}),
            Archetype("Atacante de mobilidade", {"dribles_90": 1, "corridas_progressivas_90": 1}),
        ),
    ),
}

# Métricas em que menor é melhor já chegam invertidas no percentil (ex.: gols sofridos).
METRIC_LABELS: dict[str, str] = {
    "defesas_pct": "defesas", "gols_prevenidos_90": "gols evitados", "gols_sofridos_90": "poucos gols sofridos", "saidas_90": "saídas do gol",
    "passes_longos_90": "volume de passe longo", "passes_longos_pct": "acerto no passe longo", "passes_90": "volume de passe", "passes_pct": "acerto de passe",
    "duelos_def_90": "volume de duelos defensivos", "duelos_def_pct": "duelos defensivos ganhos", "duelos_aereos_90": "volume de jogo aéreo",
    "duelos_aereos_pct": "jogo aéreo ganho", "intercecoes_90": "interceptações", "cortes_90": "desarmes", "acoes_def_sucesso_90": "ações defensivas",
    "passes_prog_90": "passes progressivos", "corridas_progressivas_90": "conduções progressivas", "cruzamentos_90": "cruzamentos",
    "cruzamentos_pct": "acerto no cruzamento", "xa_90": "xA", "passes_area_90": "passes para a área", "toques_area_90": "presença na área",
    "dribles_90": "dribles", "dribles_pct": "acerto no drible", "passes_frente_90": "passe para frente", "xg_90": "xG", "passes_chave_90": "passes-chave",
    "assist_remate_90": "passes para finalização", "passes_inteligentes_90": "passes inteligentes", "remates_90": "finalizações",
    "duelos_of_90": "duelos ofensivos", "aceleracoes_90": "acelerações", "gols_sem_penalti_90": "gols sem pênalti", "remates_golo_pct": "chutes no alvo",
    "passes_recebidos_90": "passes recebidos",
}
