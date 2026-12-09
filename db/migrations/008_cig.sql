-- Módulos de Comparação e Monitoramento (trazidos do CIG), com as tabelas do sistema original.

CREATE TABLE IF NOT EXISTS atletas_monitoramento (
  id                    SERIAL PRIMARY KEY,
  codigo                TEXT UNIQUE,
  nome                  TEXT NOT NULL,
  apelido               TEXT,
  data_nascimento       DATE,
  posicao               TEXT,
  posicao_secundaria    TEXT,
  nacionalidade         TEXT,
  altura                NUMERIC,
  pe_preferido          TEXT,
  time_atual            TEXT,
  liga                  TEXT,
  numero_camisa         INTEGER,
  data_contrato_inicio  DATE,
  data_contrato_fim     TEXT,
  empresario            TEXT,
  status                TEXT DEFAULT 'Ativo',
  valor_mercado         TEXT,
  nivel_interesse       TEXT DEFAULT 'Monitorando',
  foto_url              TEXT,
  link_externo          TEXT,
  link_video            TEXT,
  pais_liga             TEXT,
  observacoes           TEXT,
  metricas_json         JSONB DEFAULT '[]'::jsonb,
  resumo_temporada_json JSONB DEFAULT '[]'::jsonb,
  partidas_json         JSONB DEFAULT '[]'::jsonb,
  jogos_temporada_json  JSONB DEFAULT '[]'::jsonb,
  created_at            TIMESTAMP DEFAULT NOW(),
  updated_at            TIMESTAMP DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS comparacoes_atletas (
  id BIGSERIAL PRIMARY KEY,
  titulo TEXT,
  atleta_a TEXT,
  atleta_b TEXT,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS wyscout_benchmark (
  id        SERIAL PRIMARY KEY,
  tipo      TEXT UNIQUE NOT NULL,
  data_json TEXT NOT NULL,
  upload_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS cig_jogadores (
  id         SERIAL PRIMARY KEY,
  nome       TEXT NOT NULL,
  nome_norm  TEXT NOT NULL,
  clube      TEXT NOT NULL DEFAULT '',
  posicao    TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (nome_norm, clube)
);

CREATE TABLE IF NOT EXISTS lista_final (
  id                SERIAL PRIMARY KEY,
  jogador           TEXT NOT NULL,
  clube             TEXT,
  posicao           TEXT,
  idade             INTEGER,
  altura            TEXT,
  pe_preferido      TEXT,
  jogos             INTEGER,
  minutagem         INTEGER,
  gols              INTEGER,
  assistencias      INTEGER,
  perfil_tags       TEXT[],
  pontos_fisicos    TEXT,
  pontos_tecnicos   TEXT,
  pontos_taticos    TEXT,
  veredicto         TEXT,
  irc_final         NUMERIC(3,1),
  irc_classificacao TEXT,
  historico_score   INTEGER,
  nivel_competicao  INTEGER,
  adequacao_modelo  INTEGER,
  recomendacao      TEXT,
  pdf_base64        TEXT,
  pdf_filename      TEXT,
  foto_base64       TEXT,
  origem            TEXT DEFAULT 'lista_final',
  monitoramento_id  INTEGER,
  cig_jogador_id    INTEGER,
  uploaded_at       TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (jogador, clube)
);

-- Relatórios de jogadores (editor com PDF) e anexos.
CREATE TABLE IF NOT EXISTS cig_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('reports', 'observations')),
  data jsonb NOT NULL,
  revision integer NOT NULL DEFAULT 1,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id)
);
CREATE INDEX IF NOT EXISTS cig_records_tenant_kind_idx ON cig_records (tenant_id, kind, updated_at DESC);

CREATE TABLE IF NOT EXISTS cig_assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  record_id uuid NOT NULL,
  name text NOT NULL CHECK (length(name) <= 200),
  mime text NOT NULL,
  size integer NOT NULL CHECK (size > 0 AND size <= 3145728),
  bytes bytea NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, record_id) REFERENCES cig_records(tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS cig_assets_record_idx ON cig_assets (record_id);
