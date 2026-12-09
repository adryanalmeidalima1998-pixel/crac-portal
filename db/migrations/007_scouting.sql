-- Scouting do CRAC: base de ligas (Wyscout), resultados de ML e área de trabalho do departamento.
-- Banco próprio do clube. tenant_id fica como coluna fixa (um único clube) para manter o código
-- do scouting igual ao original; não há tabela de clientes nem RLS aqui.

CREATE TABLE IF NOT EXISTS scout_leagues (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   uuid,
  slug        text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9][a-z0-9-]{1,60}$'),
  name        text NOT NULL CHECK (length(name) BETWEEN 2 AND 80),
  country     text NOT NULL,
  region      text NOT NULL,
  kind        text NOT NULL DEFAULT 'liga' CHECK (kind IN ('liga', 'copa', 'base')),
  sort_order  integer NOT NULL DEFAULT 100,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS scout_datasets (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  league_id   uuid NOT NULL REFERENCES scout_leagues(id) ON DELETE CASCADE,
  season      text NOT NULL CHECK (season ~ '^[0-9]{4}(/[0-9]{2,4})?$'),
  row_count   integer NOT NULL DEFAULT 0,
  min_minutes integer NOT NULL DEFAULT 0,
  files       jsonb NOT NULL DEFAULT '[]',
  updated_at  timestamptz NOT NULL DEFAULT now(),
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (league_id, season)
);

CREATE TABLE IF NOT EXISTS scout_players (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  dataset_id    uuid NOT NULL REFERENCES scout_datasets(id) ON DELETE CASCADE,
  player_key    text NOT NULL,
  name          text NOT NULL,
  team          text NOT NULL,
  team_period   text,
  positions     text NOT NULL DEFAULT '',
  pos_group     text,
  age           integer,
  birth_year    integer,
  market_value  numeric,
  contract_end  date,
  matches       integer NOT NULL DEFAULT 0,
  minutes       integer NOT NULL DEFAULT 0,
  foot          text,
  height        integer,
  weight        integer,
  nationality   text,
  birth_country text,
  on_loan       boolean,
  metrics       jsonb NOT NULL DEFAULT '{}',
  pct           jsonb NOT NULL DEFAULT '{}',
  score         numeric,
  UNIQUE (dataset_id, player_key, team)
);
CREATE INDEX IF NOT EXISTS scout_players_dataset_idx ON scout_players (dataset_id, pos_group);
CREATE INDEX IF NOT EXISTS scout_players_key_idx ON scout_players (player_key);

CREATE TABLE IF NOT EXISTS scout_watch (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id           uuid NOT NULL,
  player_key          text NOT NULL,
  name                text NOT NULL,
  team                text,
  pos_group           text,
  list                text NOT NULL DEFAULT 'monitorar' CHECK (list IN ('carteira', 'alvo', 'monitorar')),
  observation_stage   text CHECK (observation_stage IN ('pra_ver','observando','parecer_pronto')),
  observation_reason  text CHECK (length(observation_reason) <= 1000),
  observation_next    text CHECK (length(observation_next) <= 500),
  observation_match_id text CHECK (observation_match_id ~ '^[1-9][0-9]{0,17}$'),
  observation_owner   uuid,
  notes               text CHECK (notes IS NULL OR length(notes) <= 4000),
  created_by          uuid,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, player_key)
);

CREATE TABLE IF NOT EXISTS scout_reports (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    uuid NOT NULL,
  player_key   text NOT NULL,
  player_name  text NOT NULL,
  decision     text NOT NULL CHECK (decision IN ('recomendo', 'acompanharia', 'nao_recomendo')),
  level_now    text,
  projection   text,
  ceiling      text,
  confidence   text NOT NULL DEFAULT 'moderada' CHECK (confidence IN ('alta', 'moderada', 'baixa')),
  profile      text CHECK (profile IS NULL OR length(profile) <= 6000),
  qualities    text CHECK (qualities IS NULL OR length(qualities) <= 6000),
  attention    text CHECK (attention IS NULL OR length(attention) <= 6000),
  fit          text CHECK (fit IS NULL OR length(fit) <= 6000),
  video_check  text CHECK (video_check IS NULL OR length(video_check) <= 4000),
  created_by   uuid,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS scout_reports_player_idx ON scout_reports (tenant_id, player_key, created_at DESC);

CREATE TABLE IF NOT EXISTS scout_ml_runs (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    uuid,
  status       text NOT NULL DEFAULT 'running' CHECK (status IN ('running', 'ok', 'error')),
  trigger      text NOT NULL DEFAULT 'manual',
  summary      jsonb NOT NULL DEFAULT '{}',
  error        text,
  started_at   timestamptz NOT NULL DEFAULT now(),
  finished_at  timestamptz
);

CREATE TABLE IF NOT EXISTS scout_models (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id      uuid NOT NULL REFERENCES scout_ml_runs(id) ON DELETE CASCADE,
  kind        text NOT NULL CHECK (kind IN ('archetypes', 'similarity', 'map')),
  pos_group   text NOT NULL,
  n_train     integer NOT NULL,
  params      jsonb NOT NULL DEFAULT '{}',
  metrics     jsonb NOT NULL DEFAULT '{}',
  clusters    jsonb NOT NULL DEFAULT '[]',
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS scout_models_run_idx ON scout_models (run_id, pos_group);

CREATE TABLE IF NOT EXISTS scout_player_ml (
  player_id       uuid PRIMARY KEY REFERENCES scout_players(id) ON DELETE CASCADE,
  run_id          uuid NOT NULL REFERENCES scout_ml_runs(id) ON DELETE CASCADE,
  archetype       text,
  archetype_prob  numeric,
  cluster         smallint,
  traits          jsonb NOT NULL DEFAULT '[]',
  map_x           numeric,
  map_y           numeric,
  in_training     boolean NOT NULL DEFAULT false
);

CREATE TABLE IF NOT EXISTS scout_similar (
  player_id   uuid NOT NULL REFERENCES scout_players(id) ON DELETE CASCADE,
  rank        smallint NOT NULL,
  similar_id  uuid NOT NULL REFERENCES scout_players(id) ON DELETE CASCADE,
  score       smallint NOT NULL CHECK (score BETWEEN 0 AND 100),
  PRIMARY KEY (player_id, rank)
);

CREATE TABLE IF NOT EXISTS scout_collections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('lista', 'shadow')),
  name text NOT NULL CHECK (length(name) BETWEEN 2 AND 100),
  notes text NOT NULL DEFAULT '' CHECK (length(notes) <= 2000),
  formation text CHECK (formation IN ('4-3-3', '4-2-3-1', '4-4-2')),
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  CHECK ((kind = 'shadow') = (formation IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS scout_collections_tenant_kind_idx ON scout_collections (tenant_id, kind, updated_at DESC);

CREATE TABLE IF NOT EXISTS scout_collection_players (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  collection_id uuid NOT NULL,
  player_key text NOT NULL,
  name text NOT NULL,
  team text NOT NULL,
  positions text NOT NULL,
  slot text,
  priority integer NOT NULL DEFAULT 1 CHECK (priority BETWEEN 1 AND 99),
  notes text NOT NULL DEFAULT '' CHECK (length(notes) <= 1500),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, collection_id) REFERENCES scout_collections(tenant_id, id) ON DELETE CASCADE,
  UNIQUE (collection_id, player_key)
);
