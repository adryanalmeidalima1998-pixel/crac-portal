-- Etapa 6 do ERP: CRM comercial (oportunidades, funil, propostas, tarefas, contrapartidas) e importação
-- da planilha comercial com lote original guardado. Valores confirmados vêm do contrato e das baixas.
-- Incremental e idempotente.

-- Oportunidade: uma por parceiro + cota + temporada (chave de deduplicação da importação).
CREATE TABLE IF NOT EXISTS com_oportunidades (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  numero text NOT NULL UNIQUE,
  entidade_id uuid NOT NULL REFERENCES entidades(id),
  parceiro_id uuid NOT NULL REFERENCES parceiros(id),
  temporada integer NOT NULL CHECK (temporada BETWEEN 2000 AND 2100),
  cota text CHECK (cota IS NULL OR length(cota) <= 80),
  etapa text NOT NULL DEFAULT 'prospeccao' CHECK (etapa IN ('prospeccao', 'contato', 'proposta', 'negociacao', 'contratado', 'perdido')),
  valor numeric(14,2) CHECK (valor IS NULL OR valor >= 0),
  contato_nome text CHECK (contato_nome IS NULL OR length(contato_nome) <= 120),
  contato_email text CHECK (contato_email IS NULL OR length(contato_email) <= 160),
  contato_telefone text CHECK (contato_telefone IS NULL OR length(contato_telefone) <= 40),
  responsavel_id uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  responsavel_nome text CHECK (responsavel_nome IS NULL OR length(responsavel_nome) <= 120),
  proximo_passo text CHECK (proximo_passo IS NULL OR length(proximo_passo) <= 500),
  data_retorno date,
  observacoes text CHECK (observacoes IS NULL OR length(observacoes) <= 4000),
  motivo_perda text CHECK (motivo_perda IS NULL OR length(motivo_perda) <= 500),
  contrato_id uuid REFERENCES jur_contratos(id),
  chave_dedup text NOT NULL UNIQUE,
  origem text NOT NULL DEFAULT 'manual' CHECK (origem IN ('manual', 'importacao')),
  criado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS com_oportunidades_etapa_idx ON com_oportunidades (etapa, temporada);
CREATE INDEX IF NOT EXISTS com_oportunidades_parceiro_idx ON com_oportunidades (parceiro_id);

-- Lote de importação: o arquivo original, as abas, o mapeamento e o resultado de cada linha.
CREATE TABLE IF NOT EXISTS com_importacoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  numero text NOT NULL UNIQUE,
  arquivo text NOT NULL CHECK (length(arquivo) <= 200),
  sha256 text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  tamanho integer NOT NULL CHECK (tamanho > 0 AND tamanho <= 5242880),
  conteudo bytea NOT NULL,
  temporada integer NOT NULL,
  abas jsonb NOT NULL,          -- [{nome, linha_cabecalho, cabecalho, mapeamento}]
  resultado jsonb NOT NULL,     -- [{aba, linha, acao, oportunidade, motivo, original}]
  criadas integer NOT NULL, atualizadas integer NOT NULL, sem_alteracao integer NOT NULL, rejeitadas integer NOT NULL,
  chave_envio uuid NOT NULL UNIQUE,
  criado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS com_importacoes_sha_idx ON com_importacoes (sha256);

CREATE TABLE IF NOT EXISTS com_historico (
  id bigserial PRIMARY KEY,
  oportunidade_id uuid NOT NULL REFERENCES com_oportunidades(id) ON DELETE CASCADE,
  acao text NOT NULL,
  de_etapa text,
  para_etapa text,
  alteracoes jsonb NOT NULL DEFAULT '{}',   -- {campo: [antes, depois]}
  importacao_id uuid REFERENCES com_importacoes(id),
  motivo text,
  usuario_id uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS com_propostas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  oportunidade_id uuid NOT NULL REFERENCES com_oportunidades(id) ON DELETE CASCADE,
  versao integer NOT NULL,
  valor numeric(14,2) NOT NULL CHECK (valor >= 0),
  enviada_em date NOT NULL,
  validade date,
  status text NOT NULL DEFAULT 'enviada' CHECK (status IN ('enviada', 'aceita', 'recusada', 'substituida')),
  descricao text CHECK (descricao IS NULL OR length(descricao) <= 2000),
  criado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  UNIQUE (oportunidade_id, versao)
);

CREATE TABLE IF NOT EXISTS com_tarefas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  oportunidade_id uuid NOT NULL REFERENCES com_oportunidades(id) ON DELETE CASCADE,
  descricao text NOT NULL CHECK (length(descricao) BETWEEN 2 AND 300),
  responsavel_id uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  prazo date,
  concluida_em timestamptz,
  concluida_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now()
);

-- Contrapartidas (o que o clube entrega ao patrocinador): previstas na negociação, controladas na execução.
CREATE TABLE IF NOT EXISTS com_contrapartidas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  oportunidade_id uuid NOT NULL REFERENCES com_oportunidades(id) ON DELETE CASCADE,
  descricao text NOT NULL CHECK (length(descricao) BETWEEN 2 AND 300),
  quantidade text CHECK (quantidade IS NULL OR length(quantidade) <= 40),
  prazo date,
  status text NOT NULL DEFAULT 'prevista' CHECK (status IN ('prevista', 'em_execucao', 'entregue', 'cancelada')),
  entregue_em date,
  evidencia text CHECK (evidencia IS NULL OR length(evidencia) <= 500),
  importacao_id uuid REFERENCES com_importacoes(id),
  criado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS com_contrapartidas_unica ON com_contrapartidas (oportunidade_id, lower(descricao)) WHERE status <> 'cancelada';

INSERT INTO pendencias_configuracao (chave, titulo, descricao, area) VALUES
  ('planilha_comercial', 'Enviar a planilha comercial real',
   'A importação usa um modelo com patrocinador, contato, cota, etapa, valor, responsável, próximo passo e data de retorno. Quando a planilha real chegar, os cabeçalhos dela são mapeados na própria tela de importação.', 'comercial')
ON CONFLICT (chave) DO NOTHING;
