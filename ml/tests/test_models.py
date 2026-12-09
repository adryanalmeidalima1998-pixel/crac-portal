import numpy as np
import pandas as pd
import pytest
from fastapi.testclient import TestClient

from crac_ml.features import feature_frame, impute
from crac_ml.models import fit_archetypes, fit_similarity, style, top_similar
from crac_ml.pipeline import train_frame
from crac_ml.profiles import PROFILES

CB = list(PROFILES["CB"].features)
rng = np.random.default_rng(7)


def synthetic_cb(n_per: int = 30) -> np.ndarray:
    """Três estilos claros de zagueiro, com níveis gerais diferentes misturados em cada um."""
    def block(high: list[str]) -> np.ndarray:
        base = rng.normal(40, 6, (n_per, len(CB)))
        for f in high:
            base[:, CB.index(f)] += 40
        base += rng.normal(0, 12, (n_per, 1))  # nível geral varia dentro do estilo
        return np.clip(base, 0, 100)
    return np.vstack([
        block(["passes_prog_90", "passes_90", "passes_pct", "passes_longos_pct"]),
        block(["duelos_def_90", "duelos_def_pct", "cortes_90", "acoes_def_sucesso_90"]),
        block(["duelos_aereos_90", "duelos_aereos_pct"]),
    ])


def test_style_remove_nivel_geral():
    X = np.array([[10.0, 20, 30], [60, 70, 80]])
    assert np.allclose(style(X)[0], style(X)[1])


def test_bic_encontra_os_tres_estilos_e_nomeia_pelo_futebol():
    model = fit_archetypes("CB", synthetic_cb())
    assert model is not None
    assert model.k == 3
    assert {c.label for c in model.clusters} == {"Zagueiro construtor", "Zagueiro de duelo", "Zagueiro aéreo"}
    labels, probs = model.predict(synthetic_cb(5))
    assert probs.min() > 0.5


def test_amostra_pequena_nao_treina():
    assert fit_archetypes("CB", synthetic_cb(5)[:15]) is None


def test_similaridade_nao_sugere_a_mesma_pessoa_nem_quem_esta_fora():
    X = synthetic_cb(10)
    keys = [f"p{i}" for i in range(len(X))]
    keys[1] = keys[0]  # mesma pessoa em dois clubes
    allowed = np.ones(len(X), dtype=bool)
    allowed[2] = False
    sim = fit_similarity(X)
    near = top_similar(sim, X, keys, candidates=allowed, k=5)
    assert all(j not in (0, 1) for j, _ in near[0])
    assert all(j != 2 for row in near for j, _ in row)
    assert all(0 <= s <= 100 for row in near for _, s in row)
    assert near[0][0][1] >= near[0][-1][1]
    assert 0.9 <= sim.explained <= 1.0


def test_features_imputam_pela_mediana_e_marcam_elegiveis():
    players = pd.DataFrame([
        {"id": "a", "player_key": "a", "pos_group": "CB", "minutes": 2000, "min_minutes": 900, "pct": {"duelos_def_pct": 80}},
        {"id": "b", "player_key": "b", "pos_group": "CB", "minutes": 300, "min_minutes": 900, "pct": {"duelos_def_pct": 20, "passes_90": 60}},
        {"id": "c", "player_key": "c", "pos_group": "ST", "minutes": 2000, "min_minutes": 900, "pct": {}},
    ])
    f = feature_frame(players, "CB")
    assert f["eligible"].tolist() == [True, False]
    X = impute(f, "CB")
    assert X[0, CB.index("passes_90")] == 60  # mediana do grupo
    assert not np.isnan(X).any()


def test_pipeline_completo_sem_banco():
    X = synthetic_cb(20)
    rows = [{"id": f"id{i}", "player_key": f"k{i}", "pos_group": "CB", "minutes": 2000, "min_minutes": 900,
             "pct": dict(zip(CB, map(float, x)))} for i, x in enumerate(X)]
    models, players, similar, summary = train_frame(pd.DataFrame(rows))
    assert summary["groups"]["CB"]["trained"] and summary["groups"]["ST"]["trained"] is False
    assert {m["kind"] for m in models} == {"archetypes", "similarity", "map"}
    assert len(players) == len(X) and len(similar) == len(X) * 10
    assert all(p[7] for p in players)  # todos entraram no treino


def test_api_exige_token(monkeypatch):
    from crac_ml import api
    monkeypatch.setenv("ML_SERVICE_TOKEN", "segredo-de-teste")
    client = TestClient(api.app)
    assert client.get("/").json()["status"] == "ok"
    assert client.post("/v1/scouting/train").status_code == 401
    assert client.post("/v1/scouting/train", headers={"Authorization": "Bearer errado"}).status_code == 401
    monkeypatch.setattr(api, "run_training", lambda trigger, **kw: {"status": "ok", "trigger": trigger})
    r = client.post("/v1/scouting/train?trigger=teste", headers={"Authorization": "Bearer segredo-de-teste"})
    assert r.status_code == 200 and r.json()["trigger"] == "teste"


def test_api_sem_token_configurado_recusa(monkeypatch):
    from crac_ml import api
    monkeypatch.delenv("ML_SERVICE_TOKEN", raising=False)
    assert TestClient(api.app).post("/v1/scouting/train", headers={"Authorization": "Bearer "}).status_code == 401
