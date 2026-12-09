"""Matriz de features: percentis do perfil da posição, com imputação pela mediana do grupo."""

from __future__ import annotations

import numpy as np
import pandas as pd

from .profiles import PROFILES

# Precisa de pelo menos metade das métricas do perfil para o atleta entrar no treino.
MIN_COVERAGE = 0.5


def feature_frame(players: pd.DataFrame, group: str) -> pd.DataFrame:
    """
    players: colunas id, player_key, pos_group, minutes, min_minutes, pct (dict métrica -> percentil).
    Retorna uma linha por atleta do grupo com as features do perfil, 'eligible' (minutagem da liga)
    e 'coverage' (fração de métricas presentes antes de imputar).
    """
    feats = list(PROFILES[group].features)
    g = players[players["pos_group"] == group].reset_index(drop=True)
    if g.empty:
        return pd.DataFrame(columns=["id", "player_key", "eligible", "coverage", *feats])
    mat = pd.DataFrame([{f: (p or {}).get(f, np.nan) for f in feats} for p in g["pct"]], dtype=float)
    out = pd.concat([g[["id", "player_key"]], mat], axis=1)
    out["eligible"] = (g["minutes"] >= g["min_minutes"]).to_numpy()
    out["coverage"] = mat.notna().mean(axis=1).to_numpy()
    return out


def impute(frame: pd.DataFrame, group: str, reference: pd.DataFrame | None = None) -> np.ndarray:
    """Preenche faltas (ex.: eficiência sem tentativas mínimas) com a mediana do grupo de referência."""
    feats = list(PROFILES[group].features)
    ref = reference if reference is not None else frame
    med = ref[feats].median(numeric_only=True).fillna(50.0)
    return frame[feats].fillna(med).to_numpy(dtype=float)
