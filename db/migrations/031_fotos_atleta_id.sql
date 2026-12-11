ALTER TABLE squad ADD COLUMN foto_id INTEGER;
ALTER TABLE squad ADD CONSTRAINT squad_foto_id_fkey FOREIGN KEY (foto_id) REFERENCES player_photos(id) ON DELETE SET NULL;
ALTER TABLE squad ADD CONSTRAINT squad_foto_id_key UNIQUE (foto_id);

-- O mapa antigo só informa o nome escolhido. Migra o vínculo quando o nome
-- cadastrado é exatamente o mesmo, existe uma única vez e a foto não foi compartilhada.
WITH nomes_unicos AS (
  SELECT nome, MIN(id) AS atleta_id FROM squad GROUP BY nome HAVING COUNT(*) = 1
), fotos_legadas AS (
  SELECT m.player_name, p.id AS foto_id, COUNT(*) OVER (PARTITION BY p.id) AS usos
  FROM player_photo_map m
  JOIN player_photos p ON p.id::text = substring(m.filename FROM '^/api/fotos/([0-9]+)(?:[?]v=[0-9]+)?$')
)
UPDATE squad s SET foto_id = f.foto_id
FROM nomes_unicos n JOIN fotos_legadas f ON f.player_name = n.nome
WHERE s.id = n.atleta_id AND f.usos = 1;
