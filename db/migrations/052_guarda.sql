CREATE UNIQUE INDEX pat_uma_guarda ON gov_processos ((dados->>'bem')) WHERE tipo='guarda' AND estado IN ('entregue','perdido','inventariado');
CREATE UNIQUE INDEX pat_snapshot ON gov_processos ((dados->>'bem'),(dados->>'exercicio')) WHERE tipo='depreciacao' AND estado='fechado';
