-- Etapa 1 do ERP: entidades, parceiros, naturezas e centros de custo como cadastros únicos,
-- acesso por entidade, numeração de documentos e títulos financeiros (contas a pagar e a receber)
-- com parcelas, baixas parciais e estorno rastreável. Tudo incremental: nada existente é apagado.

-- Entidades (quem é dono de cada documento). O clube entra sem CNPJ até o dado real ser informado.
CREATE TABLE IF NOT EXISTS entidades (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL UNIQUE CHECK (length(nome) BETWEEN 2 AND 120),
  nome_curto text NOT NULL UNIQUE CHECK (length(nome_curto) BETWEEN 2 AND 30),
  tipo text NOT NULL CHECK (tipo IN ('clube', 'propriedades', 'outra')),
  cnpj text CHECK (cnpj IS NULL OR cnpj ~ '^[0-9]{14}$'),
  ativa boolean NOT NULL DEFAULT true,
  observacoes text CHECK (observacoes IS NULL OR length(observacoes) <= 1000),
  criado_em timestamptz NOT NULL DEFAULT now()
);
INSERT INTO entidades (nome, nome_curto, tipo, observacoes)
VALUES ('Clube Recreativo e Atlético Catalano', 'CRAC', 'clube', 'CNPJ a informar pela administração do clube.')
ON CONFLICT (nome) DO NOTHING;

-- Quem vê o quê por entidade. Administrador vê todas sem precisar de vínculo.
CREATE TABLE IF NOT EXISTS usuario_entidades (
  usuario_id uuid NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  entidade_id uuid NOT NULL REFERENCES entidades(id) ON DELETE CASCADE,
  PRIMARY KEY (usuario_id, entidade_id)
);
INSERT INTO usuario_entidades (usuario_id, entidade_id)
SELECT u.id, e.id FROM usuarios u CROSS JOIN entidades e
WHERE e.nome_curto = 'CRAC' AND u.perfil IN ('presidencia', 'financeiro')
ON CONFLICT DO NOTHING;

-- Decisões que dependem do clube: ficam visíveis como pendência até alguém resolver.
CREATE TABLE IF NOT EXISTS pendencias_configuracao (
  chave text PRIMARY KEY,
  titulo text NOT NULL,
  descricao text NOT NULL,
  area text NOT NULL,
  resolvida_em timestamptz,
  resolvida_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  resolucao text
);
INSERT INTO pendencias_configuracao (chave, titulo, descricao, area) VALUES
  ('entidade_crac_propriedades', 'Definir a entidade da CRAC Propriedades',
   'Confirmar se a CRAC Propriedades é uma pessoa jurídica separada (CNPJ e contabilidade próprios) ou uma área do clube. Enquanto isso, ela não existe como entidade e nenhum documento é lançado em nome dela.', 'configuracoes'),
  ('cnpj_clube', 'Informar o CNPJ do clube',
   'A entidade CRAC foi criada sem CNPJ. Informe o número oficial em Configurações > Entidades.', 'configuracoes'),
  ('integracao_financeira', 'Definir o sistema financeiro oficial',
   'Se o clube já usa um sistema financeiro ou contábil oficial, definir se o portal envia os títulos para ele, recebe dele ou substitui. Até a decisão, a gravação de títulos em produção fica desligada.', 'financeiro')
ON CONFLICT (chave) DO NOTHING;

-- Parceiros: cadastro único de pessoas e empresas (fornecedor, cliente, patrocinador, atleta...).
CREATE TABLE IF NOT EXISTS parceiros (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tipo_pessoa text NOT NULL CHECK (tipo_pessoa IN ('PF', 'PJ')),
  nome text NOT NULL CHECK (length(nome) BETWEEN 2 AND 160),
  nome_fantasia text CHECK (nome_fantasia IS NULL OR length(nome_fantasia) <= 160),
  documento text CHECK (documento IS NULL OR documento ~ '^([0-9]{11}|[0-9]{14})$'),
  papeis text[] NOT NULL DEFAULT '{}' CHECK (papeis <@ ARRAY['fornecedor','cliente','patrocinador','atleta','funcionario','locatario','outro']::text[]),
  email text CHECK (email IS NULL OR length(email) <= 160),
  telefone text CHECK (telefone IS NULL OR length(telefone) <= 40),
  cidade text CHECK (cidade IS NULL OR length(cidade) <= 80),
  uf text CHECK (uf IS NULL OR uf ~ '^[A-Z]{2}$'),
  observacoes text CHECK (observacoes IS NULL OR length(observacoes) <= 2000),
  ativo boolean NOT NULL DEFAULT true,
  criado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS parceiros_documento_uq ON parceiros (documento) WHERE documento IS NOT NULL;
CREATE INDEX IF NOT EXISTS parceiros_nome_idx ON parceiros (lower(nome));

-- Naturezas financeiras = categorias já usadas pelo portal (receita/despesa), agora com código e status.
ALTER TABLE categorias ADD COLUMN IF NOT EXISTS codigo text;
ALTER TABLE categorias ADD COLUMN IF NOT EXISTS ativo boolean NOT NULL DEFAULT true;

-- Centros de custo: mesmos de antes, com código, status e (opcional) entidade.
ALTER TABLE centros_custo ADD COLUMN IF NOT EXISTS codigo text;
ALTER TABLE centros_custo ADD COLUMN IF NOT EXISTS ativo boolean NOT NULL DEFAULT true;
ALTER TABLE centros_custo ADD COLUMN IF NOT EXISTS entidade_id uuid REFERENCES entidades(id) ON DELETE SET NULL;
INSERT INTO centros_custo (nome, codigo) VALUES
  ('Futebol profissional', 'FUT'), ('Categorias de base', 'BASE'), ('Saúde e performance', 'SAU'),
  ('Administrativo', 'ADM'), ('Comercial e marketing', 'COM'), ('Patrimônio', 'PAT')
ON CONFLICT (nome) DO NOTHING;

-- Contas bancárias passam a poder pertencer a uma entidade.
ALTER TABLE contas ADD COLUMN IF NOT EXISTS entidade_id uuid REFERENCES entidades(id) ON DELETE SET NULL;

-- Numeração sequencial por tipo de documento e ano (CP-2027-0001...).
CREATE TABLE IF NOT EXISTS documento_sequencias (
  prefixo text NOT NULL,
  ano integer NOT NULL,
  ultimo integer NOT NULL DEFAULT 0,
  PRIMARY KEY (prefixo, ano)
);

-- Títulos financeiros (o documento) e suas parcelas.
CREATE TABLE IF NOT EXISTS fin_titulos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  numero text NOT NULL UNIQUE,
  tipo text NOT NULL CHECK (tipo IN ('pagar', 'receber')),
  entidade_id uuid NOT NULL REFERENCES entidades(id),
  parceiro_id uuid NOT NULL REFERENCES parceiros(id),
  natureza_id uuid NOT NULL REFERENCES categorias(id),
  centro_custo_id uuid NOT NULL REFERENCES centros_custo(id),
  descricao text NOT NULL CHECK (length(descricao) BETWEEN 2 AND 300),
  documento text CHECK (documento IS NULL OR length(documento) <= 80),
  competencia date NOT NULL CHECK (extract(day FROM competencia) = 1),
  temporada text CHECK (temporada IS NULL OR temporada ~ '^[0-9]{4}$'),
  valor_total numeric(14,2) NOT NULL CHECK (valor_total > 0),
  origem_tipo text NOT NULL DEFAULT 'manual' CHECK (origem_tipo IN ('manual', 'folha', 'contrato', 'pedido_compra', 'patrocinio', 'importacao')),
  origem_id text CHECK (origem_id IS NULL OR length(origem_id) <= 80),
  origem_descricao text CHECK (origem_descricao IS NULL OR length(origem_descricao) <= 200),
  observacoes text CHECK (observacoes IS NULL OR length(observacoes) <= 2000),
  cancelado_em timestamptz,
  cancelado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  motivo_cancelamento text,
  chave_envio uuid NOT NULL UNIQUE,
  criado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  CHECK ((cancelado_em IS NULL) = (motivo_cancelamento IS NULL))
);
CREATE INDEX IF NOT EXISTS fin_titulos_entidade_idx ON fin_titulos (entidade_id, tipo);
CREATE INDEX IF NOT EXISTS fin_titulos_parceiro_idx ON fin_titulos (parceiro_id);
CREATE INDEX IF NOT EXISTS fin_titulos_competencia_idx ON fin_titulos (competencia);

CREATE TABLE IF NOT EXISTS fin_parcelas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  titulo_id uuid NOT NULL REFERENCES fin_titulos(id) ON DELETE CASCADE,
  numero integer NOT NULL CHECK (numero BETWEEN 1 AND 360),
  vencimento date NOT NULL,
  valor numeric(14,2) NOT NULL CHECK (valor > 0),
  UNIQUE (titulo_id, numero)
);
CREATE INDEX IF NOT EXISTS fin_parcelas_vencimento_idx ON fin_parcelas (vencimento);

-- Baixas (pagamentos/recebimentos). Nunca são apagadas: o estorno marca a baixa e cancela o lançamento de caixa.
CREATE TABLE IF NOT EXISTS fin_baixas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  parcela_id uuid NOT NULL REFERENCES fin_parcelas(id),
  data_baixa date NOT NULL,
  valor numeric(14,2) NOT NULL CHECK (valor > 0),
  juros numeric(14,2) NOT NULL DEFAULT 0 CHECK (juros >= 0),
  multa numeric(14,2) NOT NULL DEFAULT 0 CHECK (multa >= 0),
  desconto numeric(14,2) NOT NULL DEFAULT 0 CHECK (desconto >= 0),
  conta_id uuid REFERENCES contas(id) ON DELETE SET NULL,
  forma text CHECK (forma IS NULL OR forma IN ('pix', 'transferencia', 'boleto', 'dinheiro', 'cartao', 'cheque', 'outra')),
  observacao text CHECK (observacao IS NULL OR length(observacao) <= 500),
  lancamento_id uuid REFERENCES lancamentos(id) ON DELETE SET NULL,
  estornada_em timestamptz,
  estornada_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  motivo_estorno text,
  chave_envio uuid NOT NULL UNIQUE,
  criado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  CHECK ((estornada_em IS NULL) = (motivo_estorno IS NULL))
);
CREATE INDEX IF NOT EXISTS fin_baixas_parcela_idx ON fin_baixas (parcela_id);

-- O lançamento de caixa gerado pela baixa aponta para ela (fluxo de caixa continua numa fonte só).
ALTER TABLE lancamentos ADD COLUMN IF NOT EXISTS origem text CHECK (origem IS NULL OR origem IN ('baixa_titulo'));
ALTER TABLE lancamentos ADD COLUMN IF NOT EXISTS origem_id uuid;
