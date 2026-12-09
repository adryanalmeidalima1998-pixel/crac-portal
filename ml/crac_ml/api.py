"""API do serviço de ML. Protegida por token compartilhado com a plataforma."""

from __future__ import annotations

import hmac
import os
from uuid import UUID

from fastapi import FastAPI, Header, HTTPException

from . import __version__
from .pipeline import InsufficientData, TrainingBusy, run_training

app = FastAPI(title="CRAC Scouting ML", version=__version__, docs_url=None, redoc_url=None)


def _check(authorization: str | None) -> None:
    token = os.environ.get("ML_SERVICE_TOKEN", "")
    given = (authorization or "").removeprefix("Bearer ").strip()
    if not token or not hmac.compare_digest(given, token):
        raise HTTPException(status_code=401, detail="não autorizado")


@app.get("/")
def health() -> dict:
    return {"service": "crac-ml", "version": __version__, "status": "ok"}


@app.post("/v1/scouting/train")
def train(authorization: str | None = Header(default=None), trigger: str = "manual", tenant_id: UUID | None = None) -> dict:
    _check(authorization)
    try:
        return run_training(trigger=trigger[:40], tenant_id=str(tenant_id) if tenant_id else None)
    except TrainingBusy as exc:
        raise HTTPException(status_code=409, detail="Já existe um treino em andamento para esta base.") from exc
    except InsufficientData as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"treino falhou: {type(exc).__name__}") from exc
