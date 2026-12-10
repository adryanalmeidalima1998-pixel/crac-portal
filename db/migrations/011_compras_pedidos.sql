-- Etapa 3 do ERP: pedido de compra e cotação.
-- O pedido aprovado é um compromisso de compra. O título a pagar NÃO nasce aqui: será gerado no
-- recebimento, a partir do documento fiscal ou da regra financeira da operação (etapa seguinte).
-- Incremental e idempotente: nada existente é apagado.

-- Alçadas passam a dizer para qual documento valem. As existentes continuam valendo para os dois.
ALTER TABLE cmp_alcadas ADD COLUMN IF NOT EXISTS documentos text[] NOT NULL DEFAULT '{requisicao,pedido}';
DO $$ BEGIN
  ALTER TABLE cmp_alcadas ADD CONSTRAINT cmp_alcadas_documentos_check
    CHECK (cardinality(documentos) > 0 AND documentos <@ ARRAY['requisicao','pedido']::text[]);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Regras de compra do clube (uma linha só). Valores iniciais provisórios, registrados como pendência.
CREATE TABLE IF NOT EXISTS cmp_parametros (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  cotacoes_minimas integer NOT NULL DEFAULT 3 CHECK (cotacoes_minimas BETWEEN 0 AND 10),
  cotacao_a_partir_de numeric(14,2) NOT NULL DEFAULT 1000.00 CHECK (cotacao_a_partir_de >= 0),
  pedido_direto_permitido boolean NOT NULL DEFAULT true,
  pedido_direto_limite numeric(14,2) CHECK (pedido_direto_limite IS NULL OR pedido_direto_limite >= 0),
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL
);
INSERT INTO cmp_parametros (id, pedido_direto_limite) VALUES (true, 2000.00) ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS cmp_pedidos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  numero text NOT NULL UNIQUE,
  entidade_id uuid NOT NULL REFERENCES entidades(id),
  fornecedor_id uuid NOT NULL REFERENCES parceiros(id),
  origem text NOT NULL CHECK (origem IN ('requisicao', 'direto')),
  justificativa_direto text CHECK (justificativa_direto IS NULL OR length(justificativa_direto) <= 2000),
  status text NOT NULL DEFAULT 'rascunho'
    CHECK (status IN ('rascunho', 'aguardando_aprovacao', 'devolvido', 'aprovado', 'enviado', 'recusado', 'cancelado')),
  status_recebimento text NOT NULL DEFAULT 'pendente' CHECK (status_recebimento IN ('pendente', 'parcial', 'recebido')),
  data_pedido date NOT NULL DEFAULT (now() AT TIME ZONE 'America/Sao_Paulo')::date,
  prazo_entrega date,
  condicao_pagamento text NOT NULL CHECK (length(condicao_pagamento) BETWEEN 2 AND 200),
  observacao text CHECK (observacao IS NULL OR length(observacao) <= 2000),
  -- Totais apurados no servidor, em reais com 2 casas.
  subtotal numeric(14,2) NOT NULL DEFAULT 0,
  desconto_itens numeric(14,2) NOT NULL DEFAULT 0,
  desconto_geral numeric(14,2) NOT NULL DEFAULT 0 CHECK (desconto_geral >= 0),
  frete numeric(14,2) NOT NULL DEFAULT 0 CHECK (frete >= 0),
  total numeric(14,2) NOT NULL DEFAULT 0 CHECK (total >= 0),
  cotacao_justificativa text CHECK (cotacao_justificativa IS NULL OR length(cotacao_justificativa) <= 2000),
  criado_por uuid NOT NULL REFERENCES usuarios(id),
  aprovador_id uuid REFERENCES usuarios(id),
  enviado_para_aprovacao_em timestamptz,
  decidido_em timestamptz,
  enviado_em timestamptz,
  chave_envio uuid NOT NULL UNIQUE,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cmp_pedidos_status_idx ON cmp_pedidos (status);
CREATE INDEX IF NOT EXISTS cmp_pedidos_fornecedor_idx ON cmp_pedidos (fornecedor_id);

CREATE TABLE IF NOT EXISTS cmp_pedido_itens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pedido_id uuid NOT NULL REFERENCES cmp_pedidos(id) ON DELETE CASCADE,
  ordem integer NOT NULL,
  requisicao_item_id uuid REFERENCES cmp_requisicao_itens(id),
  item_id uuid REFERENCES est_itens(id),
  descricao text NOT NULL CHECK (length(descricao) BETWEEN 2 AND 300),
  unidade text NOT NULL CHECK (length(unidade) BETWEEN 1 AND 10),
  quantidade numeric(14,3) NOT NULL CHECK (quantidade > 0),
  valor_unitario numeric(14,4) NOT NULL CHECK (valor_unitario >= 0),
  desconto numeric(14,2) NOT NULL DEFAULT 0 CHECK (desconto >= 0),
  valor_bruto numeric(14,2) NOT NULL,
  valor_liquido numeric(14,2) NOT NULL,   -- bruto - desconto do item
  rateio_frete numeric(14,2) NOT NULL DEFAULT 0,
  rateio_desconto_geral numeric(14,2) NOT NULL DEFAULT 0,
  valor_total numeric(14,2) NOT NULL,     -- líquido + frete - desconto geral (parte do item)
  qtd_recebida numeric(14,3) NOT NULL DEFAULT 0,
  UNIQUE (pedido_id, ordem)
);
CREATE INDEX IF NOT EXISTS cmp_pedido_itens_req_idx ON cmp_pedido_itens (requisicao_item_id);

-- Centro de custo do item ou rateio entre centros (percentual com 2 casas; soma 100%).
CREATE TABLE IF NOT EXISTS cmp_pedido_rateios (
  pedido_item_id uuid NOT NULL REFERENCES cmp_pedido_itens(id) ON DELETE CASCADE,
  centro_custo_id uuid NOT NULL REFERENCES centros_custo(id),
  percentual numeric(5,2) NOT NULL CHECK (percentual > 0 AND percentual <= 100),
  valor numeric(14,2) NOT NULL,
  PRIMARY KEY (pedido_item_id, centro_custo_id)
);

CREATE TABLE IF NOT EXISTS cmp_cotacoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pedido_id uuid NOT NULL REFERENCES cmp_pedidos(id) ON DELETE CASCADE,
  fornecedor_id uuid NOT NULL REFERENCES parceiros(id),
  valor_total numeric(14,2) NOT NULL CHECK (valor_total >= 0),
  prazo_entrega_dias integer CHECK (prazo_entrega_dias IS NULL OR prazo_entrega_dias BETWEEN 0 AND 365),
  condicao_pagamento text CHECK (condicao_pagamento IS NULL OR length(condicao_pagamento) <= 200),
  validade date,
  observacao text CHECK (observacao IS NULL OR length(observacao) <= 1000),
  escolhida boolean NOT NULL DEFAULT false,
  UNIQUE (pedido_id, fornecedor_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS cmp_cotacoes_uma_escolhida ON cmp_cotacoes (pedido_id) WHERE escolhida;

CREATE TABLE IF NOT EXISTS cmp_pedido_historico (
  id bigserial PRIMARY KEY,
  pedido_id uuid NOT NULL REFERENCES cmp_pedidos(id) ON DELETE CASCADE,
  acao text NOT NULL,
  de_status text,
  para_status text,
  motivo text,
  detalhes jsonb NOT NULL DEFAULT '{}',
  -- Confirmações (aprovar, enviar...) carregam a chave do formulário: a mesma confirmação reenviada não grava de novo.
  chave uuid UNIQUE,
  usuario_id uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now()
);

-- Cada envio ao fornecedor (o primeiro muda o status para "enviado"; os seguintes são reenvios registrados).
CREATE TABLE IF NOT EXISTS cmp_pedido_envios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pedido_id uuid NOT NULL REFERENCES cmp_pedidos(id) ON DELETE CASCADE,
  meio text NOT NULL CHECK (meio IN ('email', 'whatsapp', 'portal', 'impresso', 'outro')),
  destinatario text CHECK (destinatario IS NULL OR length(destinatario) <= 200),
  observacao text CHECK (observacao IS NULL OR length(observacao) <= 500),
  chave uuid NOT NULL UNIQUE,
  usuario_id uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now()
);

INSERT INTO pendencias_configuracao (chave, titulo, descricao, area) VALUES
  ('regras_compras', 'Confirmar as regras de cotação e de pedido direto',
   'Valores provisórios: 3 cotações para pedidos a partir de R$ 1.000,00; pedido direto (sem requisição) permitido até R$ 2.000,00, sempre com justificativa. Confirme ou ajuste em Configurações > Alçadas e regras de compras.', 'compras')
ON CONFLICT (chave) DO NOTHING;
