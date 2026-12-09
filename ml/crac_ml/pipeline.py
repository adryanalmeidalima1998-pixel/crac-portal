"""Treino completo do scouting: features -> arquétipos (GMM) -> similaridade (PCA) -> mapa 2D -> banco."""

from __future__ import annotations

import time

import numpy as np
import pandas as pd
from threadpoolctl import threadpool_limits

from . import __version__
from .db import fail_run, load_players, platform_tx, start_run, write_results
from .features import MIN_COVERAGE, feature_frame, impute
from .models import MIN_TRAIN, fit_archetypes, fit_map, fit_similarity, top_similar
from .profiles import PROFILES


def train_frame(players: pd.DataFrame, include_neighbors: bool = True) -> tuple[list[dict], list[tuple], list[tuple], dict]:
    """Treina tudo a partir de um DataFrame (sem banco). Separado para testar e para o notebook."""
    models: list[dict] = []
    player_rows: list[tuple] = []
    similar_rows: list[tuple] = []
    groups: dict[str, dict] = {}
    for group in PROFILES:
        f = feature_frame(players, group)
        f = f.loc[f["coverage"] >= MIN_COVERAGE].reset_index(drop=True)
        train_mask = f["eligible"].to_numpy(dtype=bool)
        n_train = int(train_mask.sum())
        if n_train < MIN_TRAIN:
            groups[group] = {"players": int(len(f)), "trained": False, "reason": f"amostra insuficiente ({n_train} < {MIN_TRAIN})"}
            continue
        ref = f[train_mask]
        X_all = impute(f, group, reference=ref)
        X_train = X_all[train_mask]

        if not np.any(np.std(X_train, axis=0) > 1e-9):
            groups[group] = {"players": int(len(f)), "trained": False, "reason": "métricas sem variação"}
            continue
        arch = fit_archetypes(group, X_train)
        labels, probs = arch.predict(X_all)
        sim = fit_similarity(X_train) if include_neighbors else None
        neighbors = top_similar(sim, X_all, f["player_key"].tolist(), candidates=train_mask, k=10) if sim else None
        scaler2, pca2 = fit_map(X_train)
        xy = pca2.transform(scaler2.transform(X_all))

        by_index = {c.index: c for c in arch.clusters}
        for i, pid in enumerate(f["id"]):
            c = by_index[int(labels[i])]
            low = not bool(train_mask[i])
            player_rows.append((pid, c.label, round(float(probs[i]), 3), int(labels[i]), c.traits, round(float(xy[i, 0]), 3), round(float(xy[i, 1]), 3), not low))
            if neighbors is not None:
                for rank, (j, score) in enumerate(neighbors[i], start=1):
                    similar_rows.append((pid, rank, f["id"].iloc[j], score))

        models.append({
            "kind": "archetypes", "group": group, "n_train": n_train,
            "params": {"algorithm": "GaussianMixture", "covariance_type": "diag", "k": arch.k, "selection": "BIC", "features": arch.features, "version": __version__},
            "metrics": {"bic": {str(k): round(v, 1) for k, v in arch.bic.items()}, "silhouette": None if arch.silhouette is None else round(arch.silhouette, 3)},
            "clusters": [{"index": c.index, "label": c.label, "match": c.match, "size": c.size, "traits": c.traits, "centroid": c.centroid} for c in arch.clusters],
        })
        if sim is not None:
            models.append({
                "kind": "similarity", "group": group, "n_train": n_train,
                "params": {"algorithm": "PCA + distância euclidiana", "variance_target": 0.9, "components": sim.components},
                "metrics": {"explained_variance": round(sim.explained, 3), "ref_distance_p95": round(sim.ref_distance, 3)},
            })
        models.append({
            "kind": "map", "group": group, "n_train": n_train,
            "params": {"algorithm": "PCA 2D", "loadings": {feat: [round(float(pca2.components_[0, i]), 3), round(float(pca2.components_[1, i]), 3)] for i, feat in enumerate(arch.features)}},
            "metrics": {"explained_variance": [round(float(v), 3) for v in pca2.explained_variance_ratio_]},
        })
        groups[group] = {"players": int(len(f)), "trained": True, "n_train": n_train, "k": arch.k, "silhouette": None if arch.silhouette is None else round(arch.silhouette, 3), "pca_variance": round(sim.explained, 3) if sim else None}

    summary = {"version": __version__, "players": len(player_rows), "similar_pairs": len(similar_rows), "groups": groups}
    return models, player_rows, similar_rows, summary


class TrainingBusy(Exception):
    pass


class InsufficientData(Exception):
    pass


def run_training(url: str | None = None, trigger: str = "manual", tenant_id: str | None = None) -> dict:
    t0 = time.perf_counter()
    run_id = None
    try:
        with platform_tx(url, tenant_id) as conn:
            scope = f"crac-scouting:{tenant_id or 'shared'}"
            if not conn.execute("SELECT pg_try_advisory_xact_lock(hashtextextended(%s, 0))", (scope,)).fetchone()[0]:
                raise TrainingBusy()
            run_id = start_run(url, trigger, tenant_id)
            players = load_players(conn, tenant_id)
            with threadpool_limits(limits=1):
                models, player_rows, similar_rows, summary = train_frame(players, include_neighbors=tenant_id is None)
            if not player_rows:
                raise InsufficientData("A base precisa de mais atletas com minutagem e percentis válidos na mesma posição.")
            summary["seconds"] = round(time.perf_counter() - t0, 2)
            write_results(conn, run_id, models, player_rows, similar_rows, summary, tenant_id)
        return {"run_id": run_id, "status": "ok", **summary}
    except Exception as exc:
        if run_id is not None:
            fail_run(url, run_id, f"{type(exc).__name__}: {exc}", tenant_id)
        raise
