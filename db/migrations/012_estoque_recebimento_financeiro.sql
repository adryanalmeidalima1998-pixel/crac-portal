-- Etapa 4 do ERP: entrada e baixa de estoque, recebimento do pedido de compra e integração com o Financeiro.
-- O título a pagar nasce do documento fiscal (um conjunto de parcelas por documento), nunca do recebimento
-- isolado: o mesmo documento pode cobrir várias entregas. Incremental e idempotente.

-- ---------------------------------------------------------------- cadastro do item
ALTER TABLE est_itens ADD COLUMN IF NOT EXISTS controla_lote boolean NOT NULL DEFAULT false;
ALTER TABLE est_itens ADD COLUMN IF NOT EXISTS controla_validade boolean NOT NULL DEFAULT false;

-- ---------------------------------------------------------------- livro de movimentos
ALTER TABLE est_movimentos DROP CONSTRAINT IF EXISTS est_movimentos_origem_tipo_check;
ALTER TABLE est_movimentos ADD CONSTRAINT est_movimentos_origem_tipo_check CHECK (origem_tipo IN (
  'saldo_inicial', 'inventario', 'entrega_requisicao', 'recebimento_compra', 'avulso', 'doacao', 'devolucao', 'baixa', 'estorno'));
ALTER TABLE est_movimentos ADD COLUMN IF NOT EXISTS lote text CHECK (lote IS NULL OR length(lote) BETWEEN 1 AND 40);
ALTER TABLE est_movimentos ADD COLUMN IF NOT EXISTS validade date;
ALTER TABLE est_movimentos ADD COLUMN IF NOT EXISTS documento_ref text CHECK (documento_ref IS NULL OR length(documento_ref) <= 120);
-- Baixa: motivo e destino (setor = centro de custo, requisição, dispensação a atleta/paciente, outro).
ALTER TABLE est_movimentos ADD COLUMN IF NOT EXISTS motivo text CHECK (motivo IS NULL OR motivo IN
  ('consumo', 'entrega_interna', 'dispensacao', 'perda', 'vencimento', 'avaria', 'ajuste', 'outro'));
ALTER TABLE est_movimentos ADD COLUMN IF NOT EXISTS destino_tipo text CHECK (destino_tipo IS NULL OR destino_tipo IN ('setor', 'requisicao', 'dispensacao', 'outro'));
ALTER TABLE est_movimentos ADD COLUMN IF NOT EXISTS destino_centro_custo_id uuid REFERENCES centros_custo(id);
ALTER TABLE est_movimentos ADD COLUMN IF NOT EXISTS destino_requisicao_id uuid REFERENCES cmp_requisicoes(id);
ALTER TABLE est_movimentos ADD COLUMN IF NOT EXISTS destino_descricao text CHECK (destino_descricao IS NULL OR length(destino_descricao) <= 200);
-- Estorno: o movimento oposto aponta para o original; cada movimento é estornado uma vez só.
ALTER TABLE est_movimentos ADD COLUMN IF NOT EXISTS estorno_de uuid REFERENCES est_movimentos(id);
CREATE UNIQUE INDEX IF NOT EXISTS est_movimentos_estorno_unico ON est_movimentos (estorno_de) WHERE estorno_de IS NOT NULL;
ALTER TABLE est_movimentos ADD COLUMN IF NOT EXISTS motivo_estorno text CHECK (motivo_estorno IS NULL OR length(motivo_estorno) <= 500);
CREATE INDEX IF NOT EXISTS est_movimentos_origem_idx ON est_movimentos (origem_tipo, origem_id);

-- ---------------------------------------------------------------- pedido: material ou serviço
ALTER TABLE cmp_pedidos ADD COLUMN IF NOT EXISTS natureza text NOT NULL DEFAULT 'material' CHECK (natureza IN ('material', 'servico'));
ALTER TABLE cmp_parametros ADD COLUMN IF NOT EXISTS natureza_padrao_id uuid REFERENCES categorias(id);

-- ---------------------------------------------------------------- documento fiscal
-- Identidade: entidade + fornecedor + tipo + número + série. A mesma nota pode cobrir vários recebimentos,
-- e gera um único título (com suas parcelas).
CREATE TABLE IF NOT EXISTS fin_documentos_fiscais (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entidade_id uuid NOT NULL REFERENCES entidades(id),
  fornecedor_id uuid NOT NULL REFERENCES parceiros(id),
  tipo text NOT NULL CHECK (tipo IN ('nfe', 'nfse', 'nfce', 'recibo', 'fatura', 'outro')),
  numero text NOT NULL CHECK (numero ~ '^[0-9A-Z-]{1,20}$'),
  serie text NOT NULL DEFAULT '' CHECK (serie ~ '^[0-9A-Z]{0,5}$'),
  chave_acesso text UNIQUE CHECK (chave_acesso IS NULL OR chave_acesso ~ '^[0-9]{44}$'),
  data_emissao date NOT NULL,
  valor_total numeric(14,2) NOT NULL CHECK (valor_total > 0),
  -- gerado: título criado; pendente: produção sem integração financeira definida; dispensado: sem obrigação.
  titulo_situacao text NOT NULL DEFAULT 'pendente' CHECK (titulo_situacao IN ('gerado', 'pendente', 'dispensado')),
  titulo_id uuid REFERENCES fin_titulos(id),
  criado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  UNIQUE (entidade_id, fornecedor_id, tipo, numero, serie)
);

ALTER TABLE fin_titulos DROP CONSTRAINT IF EXISTS fin_titulos_origem_tipo_check;
ALTER TABLE fin_titulos ADD CONSTRAINT fin_titulos_origem_tipo_check CHECK (origem_tipo IN
  ('manual', 'folha', 'contrato', 'pedido_compra', 'patrocinio', 'importacao', 'documento_fiscal'));
-- Segunda trava contra título duplicado: um título ativo por documento fiscal.
CREATE UNIQUE INDEX IF NOT EXISTS fin_titulos_documento_fiscal_unico ON fin_titulos (origem_id)
  WHERE origem_tipo = 'documento_fiscal' AND cancelado_em IS NULL;

-- ---------------------------------------------------------------- recebimento
CREATE TABLE IF NOT EXISTS cmp_recebimentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  numero text NOT NULL UNIQUE,
  pedido_id uuid NOT NULL REFERENCES cmp_pedidos(id),
  documento_fiscal_id uuid REFERENCES fin_documentos_fiscais(id),
  tipo text NOT NULL CHECK (tipo IN ('material', 'servico')),
  data_recebimento date NOT NULL,
  observacao text CHECK (observacao IS NULL OR length(observacao) <= 1000),
  status text NOT NULL DEFAULT 'confirmado' CHECK (status IN ('confirmado', 'estornado')),
  estornado_em timestamptz,
  estornado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  motivo_estorno text,
  chave_envio uuid NOT NULL UNIQUE,
  criado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  CHECK ((estornado_em IS NULL) = (motivo_estorno IS NULL))
);
CREATE INDEX IF NOT EXISTS cmp_recebimentos_pedido_idx ON cmp_recebimentos (pedido_id);
CREATE INDEX IF NOT EXISTS cmp_recebimentos_documento_idx ON cmp_recebimentos (documento_fiscal_id);

CREATE TABLE IF NOT EXISTS cmp_recebimento_itens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recebimento_id uuid NOT NULL REFERENCES cmp_recebimentos(id) ON DELETE CASCADE,
  pedido_item_id uuid NOT NULL REFERENCES cmp_pedido_itens(id),
  quantidade numeric(14,3) NOT NULL CHECK (quantidade > 0),          -- na unidade do pedido
  fator_conversao numeric(14,6) NOT NULL DEFAULT 1 CHECK (fator_conversao > 0), -- unidade do pedido -> unidade do estoque
  item_id uuid REFERENCES est_itens(id),                              -- nulo: consumo direto ou serviço (sem estoque)
  local_id uuid REFERENCES est_locais(id),
  lote text CHECK (lote IS NULL OR length(lote) BETWEEN 1 AND 40),
  validade date,
  movimento_id uuid REFERENCES est_movimentos(id),
  UNIQUE (recebimento_id, pedido_item_id),
  CHECK ((item_id IS NULL) = (local_id IS NULL))
);

INSERT INTO pendencias_configuracao (chave, titulo, descricao, area) VALUES
  ('natureza_compras', 'Definir a natureza financeira padrão das compras',
   'O título a pagar gerado pelo documento fiscal precisa de uma natureza de despesa. Escolha a padrão em Configurações > Alçadas e regras de compras (pode ser trocada em cada recebimento).', 'compras')
ON CONFLICT (chave) DO NOTHING;
