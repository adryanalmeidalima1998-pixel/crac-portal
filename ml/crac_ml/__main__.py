"""Treino pela linha de comando: python -m crac_ml (usa ML_DATABASE_URL)."""

import json

from .pipeline import run_training

if __name__ == "__main__":
    print(json.dumps(run_training(trigger="cli"), ensure_ascii=False, indent=2))
