-- Ligação com o clínico: restrições da ficha da fisio e dor durante testes.
-- A dor em teste deixa o atleta com a pendência "confirmar a liberação clínica" até o DM liberar.

CREATE TABLE IF NOT EXISTS dm_restricoes (
  id serial PRIMARY KEY,
  atleta_id integer REFERENCES squad(id) ON DELETE CASCADE,
  atleta text NOT NULL CHECK (length(atleta) BETWEEN 1 AND 255),
  restricao text NOT NULL CHECK (length(restricao) BETWEEN 1 AND 120),
  regiao text CHECK (regiao IS NULL OR length(regiao) <= 120),
  inicio date NOT NULL,
  fim date,
  observacao text CHECK (observacao IS NULL OR length(observacao) <= 1000),
  encerrada_em date,
  criado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  CHECK (fim IS NULL OR fim >= inicio)
);
CREATE INDEX IF NOT EXISTS dm_restricoes_atleta_idx ON dm_restricoes (atleta_id, inicio DESC);

CREATE TABLE IF NOT EXISTS dm_ocorrencias_teste (
  id serial PRIMARY KEY,
  atleta_id integer REFERENCES squad(id) ON DELETE CASCADE,
  atleta text NOT NULL CHECK (length(atleta) BETWEEN 1 AND 255),
  teste text NOT NULL CHECK (length(teste) BETWEEN 1 AND 80),
  data date NOT NULL,
  interrompeu boolean NOT NULL DEFAULT false,
  regiao text NOT NULL CHECK (length(regiao) BETWEEN 1 AND 120),
  intensidade numeric(3,1) CHECK (intensidade BETWEEN 0 AND 10),
  observacao text CHECK (observacao IS NULL OR length(observacao) <= 1000),
  liberado_em date,
  liberado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  registrado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  registrado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS dm_ocorrencias_pendentes_idx ON dm_ocorrencias_teste (data DESC) WHERE liberado_em IS NULL;
