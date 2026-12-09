# crac-ml

Machine Learning do scouting do Portal do CRAC. Serviço Python (FastAPI + scikit-learn) que lê a base de atletas no banco do portal, treina os modelos e grava os resultados que o portal mostra (estilo de jogo por posição, mapa de perfis).

- Estilo de jogo: Gaussian Mixture (covariância diagonal) sobre o estilo do atleta, k escolhido pelo BIC.
- Mapa de perfis: PCA 2D.
- Similaridade: PCA (90% da variância) + distância euclidiana.

Roda como um projeto separado na Vercel (pasta `ml`). Variáveis: `DATABASE_URL` (banco do portal) e `ML_SERVICE_TOKEN` (o mesmo valor de `CRAC_ML_TOKEN` no portal). O portal chama `POST /v1/scouting/train`.

Testes: `uv run pytest`.
