-- Etapa 13: política de custo (custo médio), inventário com contagem e ajuste autorizado, kits por atleta
-- (entrega, devolução, consumo x empréstimo) e reposição pelo mínimo. Incremental e idempotente.

-- ---------------------------------------------------------------- política de custo
CREATE TABLE IF NOT EXISTS est_parametros (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  -- medio: custo médio ponderado, atualizado nas entradas elegíveis; referencia: custo de referência do cadastro.
  politica_custo text NOT NULL DEFAULT 'medio' CHECK (politica_custo IN ('medio', 'referencia')),
  atualizado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
INSERT INTO est_parametros (id) VALUES (true) ON CONFLICT (id) DO NOTHING;

ALTER TABLE est_itens ADD COLUMN IF NOT EXISTS custo_medio numeric(14,4) CHECK (custo_medio IS NULL OR custo_medio >= 0);
ALTER TABLE est_itens ADD COLUMN IF NOT EXISTS custo_atualizado_em timestamptz;
-- consumo: sai e não volta; emprestimo: sai para alguém (uniforme, material de jogo) e deve voltar.
ALTER TABLE est_itens ADD COLUMN IF NOT EXISTS uso text NOT NULL DEFAULT 'consumo' CHECK (uso IN ('consumo', 'emprestimo'));
ALTER TABLE est_itens ADD COLUMN IF NOT EXISTS estoque_maximo numeric(14,3) CHECK (estoque_maximo IS NULL OR estoque_maximo >= 0);

-- Cada mudança do custo médio, com a entrada que a causou.
CREATE TABLE IF NOT EXISTS est_custo_historico (
  id bigserial PRIMARY KEY,
  item_id uuid NOT NULL REFERENCES est_itens(id),
  movimento_id uuid REFERENCES est_movimentos(id),
  custo_anterior numeric(14,4),
  custo_novo numeric(14,4),
  saldo_anterior numeric(14,3),
  quantidade numeric(14,3),
  custo_entrada numeric(14,4),
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS est_custo_historico_item_idx ON est_custo_historico (item_id, id);

-- ---------------------------------------------------------------- livro de movimentos
ALTER TABLE est_movimentos DROP CONSTRAINT IF EXISTS est_movimentos_origem_tipo_check;
ALTER TABLE est_movimentos ADD CONSTRAINT est_movimentos_origem_tipo_check CHECK (origem_tipo IN (
  'saldo_inicial', 'inventario', 'entrega_requisicao', 'recebimento_compra', 'avulso', 'doacao', 'devolucao', 'baixa', 'estorno', 'transferencia', 'kit'));
ALTER TABLE est_movimentos DROP CONSTRAINT IF EXISTS est_movimentos_motivo_check;
ALTER TABLE est_movimentos ADD CONSTRAINT est_movimentos_motivo_check CHECK (motivo IS NULL OR motivo IN
  ('consumo', 'entrega_interna', 'dispensacao', 'perda', 'vencimento', 'avaria', 'ajuste', 'outro', 'emprestimo'));
ALTER TABLE est_movimentos DROP CONSTRAINT IF EXISTS est_movimentos_destino_tipo_check;
ALTER TABLE est_movimentos ADD CONSTRAINT est_movimentos_destino_tipo_check CHECK (destino_tipo IS NULL OR destino_tipo IN ('setor', 'requisicao', 'dispensacao', 'outro', 'atleta'));
ALTER TABLE est_movimentos ADD COLUMN IF NOT EXISTS atleta_id integer REFERENCES squad(id) ON DELETE SET NULL;

-- ---------------------------------------------------------------- inventário
CREATE TABLE IF NOT EXISTS est_inventarios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  numero text NOT NULL UNIQUE,
  local_id uuid NOT NULL REFERENCES est_locais(id),
  -- contagem: aberto para contar; aguardando: contagem enviada, ajuste aguarda autorização; ajustado; cancelado.
  status text NOT NULL DEFAULT 'contagem' CHECK (status IN ('contagem', 'aguardando', 'ajustado', 'cancelado')),
  observacao text CHECK (observacao IS NULL OR length(observacao) <= 500),
  aberto_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  aberto_em timestamptz NOT NULL DEFAULT now(),
  enviado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  enviado_em timestamptz,
  decidido_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  decidido_em timestamptz,
  motivo_decisao text CHECK (motivo_decisao IS NULL OR length(motivo_decisao) <= 500),
  chave_envio uuid NOT NULL UNIQUE
);
-- Um inventário em andamento por local.
CREATE UNIQUE INDEX IF NOT EXISTS est_inventarios_local_aberto ON est_inventarios (local_id) WHERE status IN ('contagem', 'aguardando');

CREATE TABLE IF NOT EXISTS est_inventario_itens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  inventario_id uuid NOT NULL REFERENCES est_inventarios(id) ON DELETE CASCADE,
  item_id uuid NOT NULL REFERENCES est_itens(id),
  saldo_sistema numeric(14,3) NOT NULL,          -- foto do saldo na abertura (a diferença é contra ele)
  custo_unitario numeric(14,4),                   -- custo vigente na abertura, para valorizar a diferença
  quantidade_contada numeric(14,3) CHECK (quantidade_contada IS NULL OR quantidade_contada >= 0),
  justificativa text CHECK (justificativa IS NULL OR length(justificativa) <= 500),
  contado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  contado_em timestamptz,
  movimento_id uuid REFERENCES est_movimentos(id),
  UNIQUE (inventario_id, item_id)
);

-- ---------------------------------------------------------------- kits por atleta
CREATE TABLE IF NOT EXISTS est_kits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL UNIQUE CHECK (length(nome) BETWEEN 2 AND 80),
  descricao text CHECK (descricao IS NULL OR length(descricao) <= 300),
  ativo boolean NOT NULL DEFAULT true,
  criado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS est_kit_itens (
  kit_id uuid NOT NULL REFERENCES est_kits(id) ON DELETE CASCADE,
  item_id uuid NOT NULL REFERENCES est_itens(id),
  quantidade numeric(14,3) NOT NULL CHECK (quantidade > 0),
  PRIMARY KEY (kit_id, item_id)
);

CREATE TABLE IF NOT EXISTS est_kit_entregas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  numero text NOT NULL UNIQUE,
  atleta_id integer NOT NULL REFERENCES squad(id),
  kit_id uuid REFERENCES est_kits(id),
  local_id uuid NOT NULL REFERENCES est_locais(id),
  data_entrega date NOT NULL,
  observacao text CHECK (observacao IS NULL OR length(observacao) <= 500),
  chave_envio uuid NOT NULL UNIQUE,
  entregue_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS est_kit_entregas_atleta_idx ON est_kit_entregas (atleta_id);

CREATE TABLE IF NOT EXISTS est_kit_entrega_itens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entrega_id uuid NOT NULL REFERENCES est_kit_entregas(id) ON DELETE CASCADE,
  item_id uuid NOT NULL REFERENCES est_itens(id),
  uso text NOT NULL CHECK (uso IN ('consumo', 'emprestimo')),   -- foto do cadastro na entrega
  quantidade numeric(14,3) NOT NULL CHECK (quantidade > 0),
  movimento_id uuid NOT NULL REFERENCES est_movimentos(id),
  UNIQUE (entrega_id, item_id)
);

-- Devolução (empréstimo): volta ao estoque em bom estado, ou fica registrada como avaria ou perda.
CREATE TABLE IF NOT EXISTS est_kit_devolucoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entrega_item_id uuid NOT NULL REFERENCES est_kit_entrega_itens(id),
  quantidade numeric(14,3) NOT NULL CHECK (quantidade > 0),
  condicao text NOT NULL CHECK (condicao IN ('boa', 'avariada', 'perdida')),
  local_id uuid REFERENCES est_locais(id),
  movimento_id uuid REFERENCES est_movimentos(id),       -- só na devolução em bom estado
  data_devolucao date NOT NULL,
  observacao text CHECK (observacao IS NULL OR length(observacao) <= 500),
  chave_envio uuid NOT NULL,
  recebido_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  UNIQUE (chave_envio, entrega_item_id),
  CHECK ((condicao = 'boa') = (movimento_id IS NOT NULL))
);

-- Requisição de reposição criada pela sugestão do mínimo (rastreio de origem).
ALTER TABLE cmp_requisicoes ADD COLUMN IF NOT EXISTS origem text CHECK (origem IS NULL OR origem IN ('reposicao'));

-- ---------------------------------------------------------------- custo inicial
-- Itens já existentes começam com o custo médio das entradas com custo informado (ou o de referência).
UPDATE est_itens i SET custo_medio = COALESCE(
    (SELECT ROUND(SUM(m.quantidade * m.custo_unitario) / NULLIF(SUM(m.quantidade), 0), 4) FROM est_movimentos m
     WHERE m.item_id = i.id AND m.tipo = 'entrada' AND m.custo_unitario IS NOT NULL AND m.origem_tipo IN ('recebimento_compra', 'saldo_inicial', 'avulso')
       AND NOT EXISTS (SELECT 1 FROM est_movimentos e WHERE e.estorno_de = m.id)),
    i.custo_referencia),
  custo_atualizado_em = now()
WHERE i.custo_medio IS NULL;

INSERT INTO pendencias_configuracao (chave, titulo, descricao, area) VALUES
  ('politica_custo_estoque', 'Confirmar a política de custo do estoque',
   'O portal usa custo médio ponderado: recebimentos de compra e saldos iniciais com custo atualizam o custo médio; doações, devoluções, transferências e ajustes entram pelo custo vigente e não o alteram. Se o clube preferir o custo de referência do cadastro, troque em Estoque > Painel (administrador ou presidência).', 'estoque')
ON CONFLICT (chave) DO NOTHING;
