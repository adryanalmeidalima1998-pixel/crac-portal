"""
Modelos do scouting.

1. Arquétipos: Gaussian Mixture (covariância diagonal) sobre o ESTILO do atleta.
   Percentis misturam nível e estilo: um jogador bom em tudo e um ruim em tudo ficariam em
   clusters de "bons" e "ruins". Por isso cada linha é centrada na própria média antes do
   modelo (sobra o desenho relativo: onde ele é mais forte do que ele mesmo).
   O número de grupos (k) é escolhido pelo BIC; cada cluster recebe o nome do arquétipo
   cujo "jeito de jogar" (assinatura) mais se parece com o centróide.
2. Similaridade: PCA retendo 90% da variância e distância euclidiana no espaço reduzido.
3. Mapa: PCA com 2 componentes para visualização.
"""

from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np
from sklearn.decomposition import PCA
from sklearn.metrics import silhouette_score
from sklearn.mixture import GaussianMixture
from sklearn.preprocessing import StandardScaler

from .profiles import METRIC_LABELS, PROFILES

SEED = 42
MIN_PER_CLUSTER = 12  # evita k alto demais com pouca amostra
MIN_TRAIN = 20


@dataclass
class Cluster:
    index: int
    label: str
    match: float  # aderência da assinatura (pontos de percentil acima da média do grupo)
    size: int
    traits: list[str]
    centroid: dict[str, float]  # estilo médio do cluster (pontos acima/abaixo da média do próprio atleta)


@dataclass
class ArchetypeModel:
    group: str
    k: int
    bic: dict[int, float]
    silhouette: float | None
    n_train: int
    clusters: list[Cluster]
    scaler: StandardScaler
    gmm: GaussianMixture
    features: list[str] = field(default_factory=list)

    def predict(self, X: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
        proba = self.gmm.predict_proba(self.scaler.transform(style(X)))
        return proba.argmax(axis=1), proba.max(axis=1)


def _name_clusters(group: str, centroids: np.ndarray, sizes: np.ndarray, X: np.ndarray) -> list[Cluster]:
    """Nomeia clusters pela assinatura de arquétipo mais aderente, sem repetir nome quando possível."""
    profile = PROFILES[group]
    feats = list(profile.features)
    mean = X.mean(axis=0)
    dev = centroids - mean  # em pontos de percentil
    scores = np.zeros((len(centroids), len(profile.archetypes)))
    for j, arch in enumerate(profile.archetypes):
        w = np.array([arch.signature.get(f, 0.0) for f in feats])
        scores[:, j] = (dev * w).sum(axis=1) / w.sum()
    names: dict[int, tuple[str, float]] = {}
    used: set[int] = set()
    # atribuição gulosa pela maior aderência
    for flat in np.argsort(-scores, axis=None):
        c, a = divmod(int(flat), scores.shape[1])
        if c in names or a in used:
            continue
        if scores[c, a] >= 3.0:  # pelo menos 3 pontos de percentil acima da média do grupo
            names[c] = (profile.archetypes[a].name, float(scores[c, a]))
            used.add(a)
    clusters = []
    for c in range(len(centroids)):
        order = np.argsort(-dev[c])
        traits = [METRIC_LABELS.get(feats[i], feats[i]) for i in order[:3] if dev[c, i] > 3]
        label, match = names.get(c, ("Perfil equilibrado", float(scores[c].max())))
        clusters.append(Cluster(c, label, round(match, 1), int(sizes[c]), traits, {f: round(float(v), 1) for f, v in zip(feats, centroids[c])}))
    return clusters


def style(X: np.ndarray) -> np.ndarray:
    """Tira o nível geral (média da linha) e deixa só o perfil relativo do atleta."""
    return X - X.mean(axis=1, keepdims=True)


def fit_archetypes(group: str, X: np.ndarray, k_range: tuple[int, int] = (2, 5)) -> ArchetypeModel | None:
    n = len(X)
    if n < MIN_TRAIN:
        return None
    S = style(X)
    scaler = StandardScaler().fit(S)
    Z = scaler.transform(S)
    k_max = max(k_range[0], min(k_range[1], n // MIN_PER_CLUSTER))
    bic: dict[int, float] = {}
    models: dict[int, GaussianMixture] = {}
    for k in range(k_range[0], k_max + 1):
        gm = GaussianMixture(n_components=k, covariance_type="diag", n_init=5, random_state=SEED, reg_covar=1e-3).fit(Z)
        bic[k] = float(gm.bic(Z))
        models[k] = gm
    k = min(bic, key=bic.get)
    gm = models[k]
    hard = gm.predict(Z)
    sil = float(silhouette_score(Z, hard)) if len(set(hard)) > 1 else None
    centroids = np.vstack([S[hard == c].mean(axis=0) if (hard == c).any() else scaler.inverse_transform(gm.means_[c:c + 1])[0] for c in range(k)])
    sizes = np.bincount(hard, minlength=k)
    clusters = _name_clusters(group, centroids, sizes, S)
    return ArchetypeModel(group, k, bic, sil, n, clusters, scaler, gm, list(PROFILES[group].features))


@dataclass
class SimilarityModel:
    scaler: StandardScaler
    pca: PCA
    ref_distance: float  # percentil 95 das distâncias entre pares: vira "0% parecido"

    @property
    def components(self) -> int:
        return int(self.pca.n_components_)

    @property
    def explained(self) -> float:
        return float(self.pca.explained_variance_ratio_.sum())

    def embed(self, X: np.ndarray) -> np.ndarray:
        return self.pca.transform(self.scaler.transform(X))


def fit_similarity(X: np.ndarray, variance: float = 0.9) -> SimilarityModel:
    scaler = StandardScaler().fit(X)
    pca = PCA(n_components=variance, svd_solver="full", random_state=SEED).fit(scaler.transform(X))
    E = pca.transform(scaler.transform(X))
    d = np.sqrt(((E[:, None, :] - E[None, :, :]) ** 2).sum(-1))
    iu = np.triu_indices(len(E), k=1)
    ref = float(np.percentile(d[iu], 95)) if len(iu[0]) else 1.0
    return SimilarityModel(scaler, pca, ref or 1.0)


def top_similar(model: SimilarityModel, X: np.ndarray, keys: list[str], candidates: np.ndarray | None = None, k: int = 10) -> list[list[tuple[int, int]]]:
    """
    Para cada atleta, os k mais próximos (índice, similaridade 0..100), sem repetir a mesma pessoa.
    candidates: máscara de quem pode aparecer como sugestão (ex.: só quem tem minutagem da liga).
    """
    E = model.embed(X)
    allowed = np.ones(len(E), dtype=bool) if candidates is None else np.asarray(candidates, dtype=bool)
    d = np.sqrt(((E[:, None, :] - E[None, :, :]) ** 2).sum(-1))
    out: list[list[tuple[int, int]]] = []
    for i in range(len(E)):
        order = np.argsort(d[i])
        row: list[tuple[int, int]] = []
        for j in order:
            if j == i or not allowed[j] or keys[j] == keys[i]:
                continue
            sim = int(round(max(0.0, 1.0 - d[i, j] / model.ref_distance) * 100))
            row.append((int(j), sim))
            if len(row) == k:
                break
        out.append(row)
    return out


def fit_map(X: np.ndarray) -> tuple[StandardScaler, PCA]:
    scaler = StandardScaler().fit(X)
    return scaler, PCA(n_components=2, random_state=SEED).fit(scaler.transform(X))
