-- Portal de Gestão do CRAC: base de usuários e módulo financeiro.
-- Valores em reais com 2 casas (numeric). Datas sem fuso (date).

CREATE TABLE usuarios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE CHECK (email = lower(email)),
  nome text NOT NULL,
  senha_hash text NOT NULL,
  perfil text NOT NULL CHECK (perfil IN ('admin', 'financeiro', 'presidencia')),
  trocar_senha boolean NOT NULL DEFAULT true,
  ativo boolean NOT NULL DEFAULT true,
  criado_em timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE sessoes (
  token_hash text PRIMARY KEY,
  usuario_id uuid NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  expira_em timestamptz NOT NULL,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sessoes_usuario_idx ON sessoes (usuario_id);

CREATE TABLE contas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL UNIQUE,
  banco text,
  saldo_inicial numeric(14,2) NOT NULL DEFAULT 0,
  data_saldo_inicial date,
  ativo boolean NOT NULL DEFAULT true,
  criado_em timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE categorias (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL,
  tipo text NOT NULL CHECK (tipo IN ('receita', 'despesa')),
  grupo text,
  criado_em timestamptz NOT NULL DEFAULT now(),
  UNIQUE (nome, tipo)
);

CREATE TABLE centros_custo (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL UNIQUE,
  criado_em timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE importacoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  arquivo text NOT NULL,
  aba text,
  sha256 text NOT NULL,
  linhas_lidas integer NOT NULL,
  linhas_importadas integer NOT NULL,
  linhas_ignoradas integer NOT NULL,
  mapeamento jsonb NOT NULL,
  avisos jsonb NOT NULL DEFAULT '[]'::jsonb,
  criado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX importacoes_sha_idx ON importacoes (sha256);

CREATE TABLE lancamentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tipo text NOT NULL CHECK (tipo IN ('receita', 'despesa')),
  descricao text NOT NULL CHECK (length(descricao) BETWEEN 1 AND 300),
  categoria_id uuid REFERENCES categorias(id) ON DELETE SET NULL,
  centro_custo_id uuid REFERENCES centros_custo(id) ON DELETE SET NULL,
  conta_id uuid REFERENCES contas(id) ON DELETE SET NULL,
  contraparte text,
  documento text,
  competencia date NOT NULL,
  vencimento date,
  pagamento date,
  valor numeric(14,2) NOT NULL CHECK (valor > 0),
  situacao text NOT NULL DEFAULT 'previsto' CHECK (situacao IN ('previsto', 'realizado', 'cancelado')),
  observacoes text,
  importacao_id uuid REFERENCES importacoes(id) ON DELETE CASCADE,
  criado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  CHECK (situacao <> 'realizado' OR pagamento IS NOT NULL)
);
CREATE INDEX lancamentos_competencia_idx ON lancamentos (competencia);
CREATE INDEX lancamentos_pagamento_idx ON lancamentos (pagamento) WHERE situacao = 'realizado';
CREATE INDEX lancamentos_vencimento_idx ON lancamentos (vencimento) WHERE situacao = 'previsto';
CREATE INDEX lancamentos_categoria_idx ON lancamentos (categoria_id);
CREATE INDEX lancamentos_centro_idx ON lancamentos (centro_custo_id);
CREATE INDEX lancamentos_importacao_idx ON lancamentos (importacao_id);

CREATE TABLE orcamento (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ano integer NOT NULL CHECK (ano BETWEEN 2000 AND 2100),
  mes integer NOT NULL CHECK (mes BETWEEN 1 AND 12),
  categoria_id uuid NOT NULL REFERENCES categorias(id) ON DELETE CASCADE,
  valor numeric(14,2) NOT NULL CHECK (valor >= 0),
  UNIQUE (ano, mes, categoria_id)
);

CREATE TABLE auditoria (
  id bigserial PRIMARY KEY,
  usuario_id uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  acao text NOT NULL,
  alvo text,
  detalhes jsonb NOT NULL DEFAULT '{}'::jsonb,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX auditoria_data_idx ON auditoria (criado_em DESC);
