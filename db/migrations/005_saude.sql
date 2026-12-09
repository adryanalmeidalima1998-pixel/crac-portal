-- Saúde e performance: departamento médico, elenco e status de recuperação.
-- Mesma estrutura do sistema do corpo técnico do Guarani, sem dados de lá.

ALTER TABLE usuarios DROP CONSTRAINT IF EXISTS usuarios_perfil_check;
ALTER TABLE usuarios ADD CONSTRAINT usuarios_perfil_check CHECK (perfil IN ('admin', 'financeiro', 'presidencia', 'saude', 'comissao'));

-- Elenco
CREATE TABLE squad (
  id              SERIAL PRIMARY KEY,
  nome            VARCHAR(255) NOT NULL,
  posicao         VARCHAR(100),
  numero          INTEGER,
  altura          NUMERIC(5,1),
  peso            NUMERIC(5,1),
  pe_dominante    VARCHAR(20),
  data_nascimento DATE,
  contrato_inicio DATE,
  contrato_fim    DATE,
  ativo           BOOLEAN DEFAULT true,
  criado_em       TIMESTAMP DEFAULT NOW()
);

-- Departamento médico: casos abertos e atendimentos do dia
CREATE TABLE dm_cases (
  id                SERIAL PRIMARY KEY,
  jogador           VARCHAR(255) NOT NULL,
  parte_corporal    VARCHAR(100),
  tipo_lesao        VARCHAR(100),
  diagnostico       VARCHAR(255),
  hd_texto          TEXT,
  estagio           VARCHAR(100),
  status            VARCHAR(50)  DEFAULT 'Tratamento',
  membro            VARCHAR(20),
  sintomatico       BOOLEAN      DEFAULT TRUE,
  conduta           TEXT,
  data_entrada      DATE,
  data_lesao        DATE,
  data_exame        DATE,
  data_cirurgia     DATE,
  previsao_retorno  DATE,
  observacoes       TEXT,
  criado_em         TIMESTAMP    DEFAULT NOW(),
  atualizado_em     TIMESTAMP    DEFAULT NOW()
);

CREATE TABLE dm_logs (
  id               SERIAL PRIMARY KEY,
  data             DATE,
  jogador          VARCHAR(255),
  posicao          VARCHAR(100),
  pe_dominante     VARCHAR(30),
  categoria        VARCHAR(50)  DEFAULT 'Profissional',
  periodo          VARCHAR(30),
  local_queixa     VARCHAR(100),
  membro_afetado   VARCHAR(50),
  hd               VARCHAR(255),
  tipo_trabalho    VARCHAR(100),
  pre_pos          VARCHAR(30),
  observacoes      TEXT,
  criado_em        TIMESTAMP DEFAULT NOW()
);
CREATE INDEX dm_logs_data_idx ON dm_logs (data DESC);

-- Histórico por temporada (casos que tiveram alta e registros lançados à mão)
CREATE TABLE dm_historico (
  id             SERIAL PRIMARY KEY,
  temporada      VARCHAR(10) NOT NULL,
  jogador        VARCHAR(255) NOT NULL,
  diagnostico    TEXT,
  parte_corporal VARCHAR(100),
  tipo_lesao     VARCHAR(100),
  membro         VARCHAR(20),
  gravidade      VARCHAR(20),
  cirurgia       BOOLEAN DEFAULT FALSE,
  data_lesao     DATE,
  data_entrada   DATE,
  data_alta      DATE,
  dias_fora      INTEGER,
  conduta        TEXT,
  observacoes    TEXT,
  estagio_final  VARCHAR(100),
  origem         VARCHAR(20) DEFAULT 'manual',
  caso_id        INTEGER,
  atendimentos   INTEGER,
  editado        BOOLEAN DEFAULT FALSE,
  criado_em      TIMESTAMP DEFAULT NOW(),
  atualizado_em  TIMESTAMP DEFAULT NOW()
);
CREATE INDEX dm_historico_temporada_idx ON dm_historico (temporada);

-- Status de recuperação pós-jogo e valores de referência (basais)
CREATE TABLE status_recuperacao (
  id                SERIAL PRIMARY KEY,
  partida           VARCHAR(255) NOT NULL,
  data_partida      DATE         NOT NULL,
  jogador           VARCHAR(255) NOT NULL,
  recuperacao       VARCHAR(20)  DEFAULT NULL,
  recuperacao_nota  INTEGER      DEFAULT NULL,
  cmj               VARCHAR(20)  DEFAULT NULL,
  cmj_valor         DECIMAL(6,2) DEFAULT NULL,
  cmj_es            DECIMAL(8,4) DEFAULT NULL,
  pcr               VARCHAR(20)  DEFAULT NULL,
  pcr_valor         DECIMAL(8,4) DEFAULT NULL,
  pcr_es            DECIMAL(8,4) DEFAULT NULL,
  forca             VARCHAR(20)  DEFAULT NULL,
  forca_esquerda    DECIMAL(8,2) DEFAULT NULL,
  forca_direita     DECIMAL(8,2) DEFAULT NULL,
  forca_absoluta    DECIMAL(8,2) DEFAULT NULL,
  forca_assimetria  DECIMAL(8,4) DEFAULT NULL,
  forca_queda_pct   DECIMAL(8,4) DEFAULT NULL,
  criado_em         TIMESTAMP    DEFAULT NOW(),
  atualizado_em     TIMESTAMP    DEFAULT NOW()
);

CREATE TABLE cmj_basal (
  id            SERIAL PRIMARY KEY,
  jogador       VARCHAR(255) UNIQUE NOT NULL,
  basal         DECIMAL(6,2) NOT NULL,
  atualizado_em TIMESTAMP DEFAULT NOW()
);
CREATE TABLE pcr_basal (
  id            SERIAL PRIMARY KEY,
  jogador       VARCHAR(255) UNIQUE NOT NULL,
  basal         DECIMAL(8,4) NOT NULL,
  atualizado_em TIMESTAMP DEFAULT NOW()
);
CREATE TABLE forca_basal (
  id                    SERIAL PRIMARY KEY,
  jogador               VARCHAR(255) UNIQUE NOT NULL,
  absoluta_apresentacao DECIMAL(8,2) DEFAULT NULL,
  basal                 DECIMAL(8,2) DEFAULT NULL,
  atualizado_em         TIMESTAMP DEFAULT NOW()
);

-- Fotos dos atletas (guardadas no próprio banco) e vínculo atleta -> foto
CREATE TABLE player_photos (
  id             SERIAL PRIMARY KEY,
  canonical_name VARCHAR(255) UNIQUE NOT NULL,
  filename       VARCHAR(255),
  mime           VARCHAR(40) NOT NULL,
  dados          BYTEA NOT NULL,
  created_at     TIMESTAMP DEFAULT NOW(),
  updated_at     TIMESTAMP DEFAULT NOW()
);
CREATE TABLE player_photo_map (
  id          SERIAL PRIMARY KEY,
  player_name TEXT NOT NULL UNIQUE,
  filename    TEXT NOT NULL,
  updated_at  TIMESTAMPTZ DEFAULT NOW()
);
