"""Acesso ao Postgres com o papel crac_ml e separação entre base privada e compartilhada."""

from __future__ import annotations

import os
from contextlib import contextmanager
from typing import Iterator

import pandas as pd
import psycopg
from psycopg.types.json import Jsonb

# A query de entrada do modelo: só atletas com posição classificada, com a minutagem mínima da liga.
LOAD_SQL = """
SELECT p.id::text AS id, p.player_key, p.pos_group, p.minutes, d.min_minutes, p.pct
FROM scout_players p
JOIN scout_datasets d ON d.id = p.dataset_id
JOIN scout_leagues l ON l.id = d.league_id
WHERE p.pos_group IS NOT NULL AND l.tenant_id IS NOT DISTINCT FROM %s::uuid
ORDER BY p.pos_group, p.player_key, p.team  -- ordem estável entre reimportações: o treino é reproduzível
"""


def database_url() -> str:
    url = os.environ.get("ML_DATABASE_URL") or os.environ.get("DATABASE_URL")
    if not url:
        raise RuntimeError("ML_DATABASE_URL não definida")
    return url


@contextmanager
def platform_tx(url: str | None = None, tenant_id: str | None = None) -> Iterator[psycopg.Connection]:
    with psycopg.connect(url or database_url(), autocommit=False) as conn:
        with conn.transaction():
            if tenant_id is None:
                conn.execute("SELECT set_config('app.platform', 'on', true)")
            else:
                conn.execute("SELECT set_config('app.tenant_id', %s, true)", (tenant_id,))
            yield conn


def load_players(conn: psycopg.Connection, tenant_id: str | None = None) -> pd.DataFrame:
    with conn.cursor() as cur:
        cur.execute(LOAD_SQL, (tenant_id,))
        cols = [c.name for c in cur.description]
        return pd.DataFrame(cur.fetchall(), columns=cols)


def start_run(url: str | None, trigger: str, tenant_id: str | None = None) -> str:
    with platform_tx(url, tenant_id) as conn:
        return conn.execute(
            "INSERT INTO scout_ml_runs (trigger, tenant_id) VALUES (%s, %s) RETURNING id::text",
            (trigger, tenant_id),
        ).fetchone()[0]


def fail_run(url: str | None, run_id: str, error: str, tenant_id: str | None = None) -> None:
    with platform_tx(url, tenant_id) as conn:
        conn.execute("UPDATE scout_ml_runs SET status = 'error', error = %s, finished_at = now() WHERE id = %s", (error[:2000], run_id))


def write_results(conn: psycopg.Connection, run_id: str, models: list[dict], player_rows: list[tuple], similar_rows: list[tuple], summary: dict, tenant_id: str | None = None) -> None:
    """Troca os resultados anteriores pelos novos numa transação só: a tela nunca vê metade de um treino."""
    if tenant_id is None:
        conn.execute("DELETE FROM scout_similar")
    conn.execute(
        "DELETE FROM scout_player_ml WHERE run_id IN (SELECT id FROM scout_ml_runs WHERE tenant_id IS NOT DISTINCT FROM %s::uuid)",
        (tenant_id,),
    )
    with conn.cursor() as cur:
        for m in models:
            cur.execute(
                "INSERT INTO scout_models (run_id, kind, pos_group, n_train, params, metrics, clusters) VALUES (%s, %s, %s, %s, %s, %s, %s)",
                (run_id, m["kind"], m["group"], m["n_train"], Jsonb(m["params"]), Jsonb(m["metrics"]), Jsonb(m.get("clusters", []))),
            )
        cur.executemany(
            "INSERT INTO scout_player_ml (player_id, run_id, archetype, archetype_prob, cluster, traits, map_x, map_y, in_training) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)",
            [(pid, run_id, arch, prob, cl, Jsonb(traits), x, y, tr) for pid, arch, prob, cl, traits, x, y, tr in player_rows],
        )
        cur.executemany("INSERT INTO scout_similar (player_id, rank, similar_id, score) VALUES (%s, %s, %s, %s)", similar_rows)
    conn.execute("UPDATE scout_ml_runs SET status = 'ok', summary = %s, finished_at = now() WHERE id = %s", (Jsonb(summary), run_id))
    # guarda só o histórico recente de treinos
    conn.execute(
        "DELETE FROM scout_ml_runs WHERE tenant_id IS NOT DISTINCT FROM %s::uuid AND id NOT IN "
        "(SELECT id FROM scout_ml_runs WHERE tenant_id IS NOT DISTINCT FROM %s::uuid ORDER BY started_at DESC LIMIT 30)",
        (tenant_id, tenant_id),
    )
