-- Padroniza as posições existentes no mesmo cadastro do elenco.
UPDATE squad
SET posicao = CASE WHEN lower(btrim(posicao)) IN ('meia', 'meia ofensivo') THEN 'Meia Ofensivo' ELSE 'Médio' END
WHERE lower(btrim(posicao)) IN ('meia', 'meia ofensivo', 'medio', 'médio')
  AND posicao NOT IN ('Meia Ofensivo', 'Médio');
