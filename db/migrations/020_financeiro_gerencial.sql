-- Etapa 12: Financeiro gerencial. Orçamento por entidade, centro de custo, natureza e competência; ligação da
-- folha com centros e naturezas (custos); conciliação bancária por extrato (OFX ou CSV); decisões em aberto.
-- Os valores comprometidos e realizados não são gravados: saem das origens (pedidos, documentos fiscais, títulos,
-- baixas e lançamentos) em src/server/finance/gerencial.ts, para não haver segunda cópia nem contagem dupla.

-- ---------------------------------------------------------------- orçamento
CREATE TABLE IF NOT EXISTS fin_orcamento (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entidade_id uuid NOT NULL REFERENCES entidades(id),
  centro_custo_id uuid NOT NULL REFERENCES centros_custo(id),
  natureza_id uuid NOT NULL REFERENCES categorias(id),
  competencia date NOT NULL CHECK (competencia = date_trunc('month', competencia)::date),
  valor numeric(14,2) NOT NULL CHECK (valor >= 0),
  observacao text CHECK (observacao IS NULL OR length(observacao) <= 300),
  atualizado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  UNIQUE (entidade_id, centro_custo_id, natureza_id, competencia)
);
CREATE INDEX IF NOT EXISTS fin_orcamento_comp_idx ON fin_orcamento (competencia);

-- Cada alteração do orçado fica registrada (valor anterior e novo).
CREATE TABLE IF NOT EXISTS fin_orcamento_historico (
  id bigserial PRIMARY KEY,
  entidade_id uuid NOT NULL,
  centro_custo_id uuid NOT NULL,
  natureza_id uuid NOT NULL,
  competencia date NOT NULL,
  valor_anterior numeric(14,2),
  valor_novo numeric(14,2),
  motivo text CHECK (motivo IS NULL OR length(motivo) <= 300),
  usuario_id uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS fin_orcamento_hist_idx ON fin_orcamento_historico (entidade_id, centro_custo_id, natureza_id, competencia);

-- ---------------------------------------------------------------- folha e custos
-- Grupo da folha (Elenco, Comissão técnica, ...) -> centro de custo e natureza, para o custo de pessoal entrar
-- nos custos e no orçamento de forma agregada (sem nomes nem salários individuais).
CREATE TABLE IF NOT EXISTS fin_folha_mapa (
  grupo text PRIMARY KEY CHECK (length(grupo) BETWEEN 2 AND 80),
  entidade_id uuid NOT NULL REFERENCES entidades(id),
  centro_custo_id uuid NOT NULL REFERENCES centros_custo(id),
  natureza_id uuid NOT NULL REFERENCES categorias(id),
  atualizado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  atualizado_em timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------- conciliação bancária
CREATE TABLE IF NOT EXISTS fin_extratos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conta_id uuid NOT NULL REFERENCES contas(id),
  arquivo_nome text CHECK (arquivo_nome IS NULL OR length(arquivo_nome) <= 200),
  arquivo_hash text NOT NULL CHECK (length(arquivo_hash) = 64),
  formato text NOT NULL CHECK (formato IN ('ofx', 'csv')),
  periodo_de date,
  periodo_ate date,
  linhas integer NOT NULL DEFAULT 0,
  importado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  UNIQUE (conta_id, arquivo_hash)
);

CREATE TABLE IF NOT EXISTS fin_extrato_linhas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  extrato_id uuid NOT NULL REFERENCES fin_extratos(id) ON DELETE CASCADE,
  conta_id uuid NOT NULL REFERENCES contas(id),
  data date NOT NULL,
  valor numeric(14,2) NOT NULL CHECK (valor <> 0),   -- positivo: crédito; negativo: débito
  descricao text NOT NULL CHECK (length(descricao) <= 300),
  identificador text NOT NULL CHECK (length(identificador) BETWEEN 1 AND 120), -- FITID do OFX ou hash da linha do CSV
  situacao text NOT NULL DEFAULT 'pendente' CHECK (situacao IN ('pendente', 'conciliado', 'ignorado')),
  lancamento_id uuid REFERENCES lancamentos(id) ON DELETE SET NULL,
  regra text CHECK (regra IS NULL OR regra IN ('automatica', 'manual')),
  conciliado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  conciliado_em timestamptz,
  motivo text CHECK (motivo IS NULL OR length(motivo) <= 300),
  UNIQUE (conta_id, identificador),
  CHECK ((situacao = 'conciliado') = (lancamento_id IS NOT NULL))
);
-- Um lançamento concilia com uma linha de extrato só.
CREATE UNIQUE INDEX IF NOT EXISTS fin_extrato_lanc_uniq ON fin_extrato_linhas (lancamento_id) WHERE lancamento_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS fin_extrato_linhas_conta_idx ON fin_extrato_linhas (conta_id, data);

-- ---------------------------------------------------------------- decisões em aberto
INSERT INTO pendencias_configuracao (chave, titulo, descricao, area) VALUES
  ('emissao_fiscal', 'Decidir a emissão fiscal do clube',
   'Quem emite as notas fiscais de receita (patrocínio, aluguel de espaços, locação da CRAC Propriedades): o contador, o sistema da prefeitura (NFS-e) ou um emissor integrado ao portal. Até a decisão, o portal registra o título a receber e o contrato; o número da nota, quando houver, vai no campo documento do título. Nenhuma nota é emitida pelo portal.', 'financeiro'),
  ('fonte_bancaria', 'Definir a fonte bancária da conciliação',
   'A conciliação aceita o extrato do banco em OFX (exportação padrão dos bancos) ou CSV (data, descrição e valor). Se o banco do clube oferecer API ou o contador enviar o extrato por outro meio, avaliar a integração direta.', 'financeiro'),
  ('orcamento_inicial', 'Cadastrar o orçamento por centro de custo',
   'O comparativo previsto x comprometido x realizado usa o orçamento lançado em Financeiro > Orçamento (por centro de custo, natureza e mês). Sem orçamento, o portal mostra só o comprometido e o realizado.', 'financeiro')
ON CONFLICT (chave) DO NOTHING;
