-- A planilha do CRAC usa escalas próprias e envia pré e pós no mesmo arquivo.
CREATE TABLE IF NOT EXISTS fis_bem_estar_crac (
  atleta_id integer NOT NULL REFERENCES squad(id) ON DELETE CASCADE,
  data date NOT NULL,
  momento text NOT NULL CHECK (momento IN ('pre', 'pos')),
  respondido_em timestamp NOT NULL,
  prontidao jsonb,
  pse smallint CHECK (pse BETWEEN 0 AND 10),
  duracao_min numeric(7,2) CHECK (duracao_min BETWEEN 1 AND 1440),
  PRIMARY KEY (atleta_id, data, momento),
  CHECK ((momento = 'pre' AND prontidao IS NOT NULL AND pse IS NULL AND duracao_min IS NULL)
      OR (momento = 'pos' AND prontidao IS NULL))
);
CREATE INDEX IF NOT EXISTS fis_bem_estar_crac_data ON fis_bem_estar_crac (data DESC);

CREATE TABLE IF NOT EXISTS fis_bem_estar_crac_sincronia (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  tentativa_em timestamptz,
  sincronizado_em timestamptz,
  erro boolean NOT NULL DEFAULT false,
  respostas integer NOT NULL DEFAULT 0,
  invalidas integer NOT NULL DEFAULT 0,
  incompletas integer NOT NULL DEFAULT 0,
  sem_vinculo text[] NOT NULL DEFAULT '{}'
);
INSERT INTO fis_bem_estar_crac_sincronia (id) VALUES (true) ON CONFLICT DO NOTHING;

-- A planilha prevalece no mesmo dia e momento. Os lançamentos anteriores continuam armazenados.
CREATE OR REPLACE VIEW fis_bem_estar_consulta AS
SELECT b.atleta_id, b.data, b.momento, b.sono, b.horas_sono, b.recuperacao, b.urina, b.dor, b.dor_local, b.gastro, b.peso,
       b.pse, b.duracao_min::numeric AS duracao_min, b.origem, NULL::jsonb AS prontidao
FROM fis_bem_estar b
WHERE NOT EXISTS (
  SELECT 1 FROM fis_bem_estar_crac g
  WHERE (g.atleta_id, g.data, g.momento) = (b.atleta_id, b.data, b.momento)
)
UNION ALL
SELECT g.atleta_id, g.data, g.momento, NULL::numeric, NULL::numeric, NULL::numeric, NULL::smallint, NULL::numeric,
       NULL::text, NULL::text, NULL::numeric, g.pse::numeric, g.duracao_min, 'google'::text, g.prontidao
FROM fis_bem_estar_crac g;
