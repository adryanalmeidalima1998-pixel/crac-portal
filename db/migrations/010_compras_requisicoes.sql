-- Etapa 2 do ERP: requisição de compra com itens, alçadas de aprovação, histórico e anexos,
-- e o mínimo de estoque que ela usa (catálogo, locais, movimentos e reservas). Incremental.

-- Perfis novos: equipe de Compras e Almoxarifado.
ALTER TABLE usuarios DROP CONSTRAINT IF EXISTS usuarios_perfil_check;
ALTER TABLE usuarios ADD CONSTRAINT usuarios_perfil_check
  CHECK (perfil IN ('admin', 'presidencia', 'financeiro', 'executivo', 'saude', 'comissao', 'administrativo', 'compras', 'almoxarifado'));

-- Requisições pertencem a uma entidade: todo usuário ativo passa a enxergar o CRAC (a entidade padrão).
INSERT INTO usuario_entidades (usuario_id, entidade_id)
SELECT u.id, e.id FROM usuarios u CROSS JOIN entidades e WHERE e.nome_curto = 'CRAC' AND u.ativo
ON CONFLICT DO NOTHING;

-- ---------------------------------------------------------------- estoque (o que a requisição consulta)
CREATE TABLE IF NOT EXISTS est_locais (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL UNIQUE CHECK (length(nome) BETWEEN 2 AND 80),
  entidade_id uuid REFERENCES entidades(id),
  ativo boolean NOT NULL DEFAULT true,
  criado_em timestamptz NOT NULL DEFAULT now()
);
INSERT INTO est_locais (nome, entidade_id)
SELECT x.nome, e.id FROM (VALUES ('Almoxarifado'), ('Rouparia'), ('Departamento médico'), ('Cozinha e refeitório')) x(nome)
CROSS JOIN entidades e WHERE e.nome_curto = 'CRAC'
ON CONFLICT (nome) DO NOTHING;

CREATE TABLE IF NOT EXISTS est_itens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo text NOT NULL UNIQUE CHECK (codigo ~ '^[A-Z0-9][A-Z0-9.-]{1,29}$'),
  descricao text NOT NULL CHECK (length(descricao) BETWEEN 2 AND 160),
  unidade text NOT NULL CHECK (length(unidade) BETWEEN 1 AND 10),
  categoria text CHECK (categoria IS NULL OR length(categoria) <= 60),
  estoque_minimo numeric(14,3) NOT NULL DEFAULT 0 CHECK (estoque_minimo >= 0),
  custo_referencia numeric(14,2) CHECK (custo_referencia IS NULL OR custo_referencia >= 0),
  ativo boolean NOT NULL DEFAULT true,
  criado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now()
);

-- Livro de movimentos: o saldo físico é a soma. Nada é apagado; correção é outro movimento.
CREATE TABLE IF NOT EXISTS est_movimentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  numero text NOT NULL UNIQUE,
  item_id uuid NOT NULL REFERENCES est_itens(id),
  local_id uuid NOT NULL REFERENCES est_locais(id),
  tipo text NOT NULL CHECK (tipo IN ('entrada', 'saida', 'ajuste_entrada', 'ajuste_saida')),
  quantidade numeric(14,3) NOT NULL CHECK (quantidade > 0),
  custo_unitario numeric(14,2) CHECK (custo_unitario IS NULL OR custo_unitario >= 0),
  data_movimento date NOT NULL,
  origem_tipo text NOT NULL CHECK (origem_tipo IN ('saldo_inicial', 'inventario', 'entrega_requisicao', 'recebimento_compra', 'avulso')),
  origem_id uuid,
  observacao text CHECK (observacao IS NULL OR length(observacao) <= 500),
  chave_envio uuid NOT NULL UNIQUE,
  criado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS est_movimentos_item_local_idx ON est_movimentos (item_id, local_id);

-- ---------------------------------------------------------------- requisição de compra
CREATE TABLE IF NOT EXISTS cmp_requisicoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  numero text NOT NULL UNIQUE,
  entidade_id uuid NOT NULL REFERENCES entidades(id),
  solicitante_id uuid NOT NULL REFERENCES usuarios(id),
  area_id uuid NOT NULL REFERENCES centros_custo(id),
  data_necessidade date NOT NULL,
  prioridade text NOT NULL DEFAULT 'normal' CHECK (prioridade IN ('baixa', 'normal', 'alta', 'urgente')),
  justificativa text NOT NULL CHECK (length(justificativa) BETWEEN 5 AND 2000),
  status text NOT NULL DEFAULT 'rascunho'
    CHECK (status IN ('rascunho', 'aguardando_aprovacao', 'devolvida', 'aprovada', 'recusada', 'cancelada', 'concluida')),
  valor_compra_estimado numeric(14,2) NOT NULL DEFAULT 0,
  enviada_em timestamptz,
  aprovador_id uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  decidida_em timestamptz,
  chave_envio uuid NOT NULL UNIQUE,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cmp_requisicoes_status_idx ON cmp_requisicoes (status, entidade_id);
CREATE INDEX IF NOT EXISTS cmp_requisicoes_solicitante_idx ON cmp_requisicoes (solicitante_id);

CREATE TABLE IF NOT EXISTS cmp_requisicao_itens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  requisicao_id uuid NOT NULL REFERENCES cmp_requisicoes(id) ON DELETE CASCADE,
  ordem integer NOT NULL CHECK (ordem BETWEEN 1 AND 200),
  item_id uuid REFERENCES est_itens(id),
  descricao text NOT NULL CHECK (length(descricao) BETWEEN 2 AND 300),
  unidade text NOT NULL CHECK (length(unidade) BETWEEN 1 AND 10),
  quantidade numeric(14,3) NOT NULL CHECK (quantidade > 0),
  valor_unitario_estimado numeric(14,2) CHECK (valor_unitario_estimado IS NULL OR valor_unitario_estimado >= 0),
  centro_custo_id uuid NOT NULL REFERENCES centros_custo(id),
  justificativa text CHECK (justificativa IS NULL OR length(justificativa) <= 1000),
  data_necessidade date,
  -- Atendimento: parte pelo almoxarifado (reservada na aprovação, baixada na entrega) e parte por compra.
  local_atendimento_id uuid REFERENCES est_locais(id),
  qtd_estoque numeric(14,3) NOT NULL DEFAULT 0 CHECK (qtd_estoque >= 0),
  qtd_compra numeric(14,3) NOT NULL DEFAULT 0 CHECK (qtd_compra >= 0),
  status_compra text CHECK (status_compra IS NULL OR status_compra IN ('pendente', 'em_cotacao', 'comprado', 'cancelado')),
  UNIQUE (requisicao_id, ordem),
  CHECK (qtd_estoque + qtd_compra = quantidade),
  CHECK (qtd_estoque = 0 OR (item_id IS NOT NULL AND local_atendimento_id IS NOT NULL))
);

-- Reserva de saldo feita na aprovação. A baixa física (movimento de saída) só acontece na entrega.
CREATE TABLE IF NOT EXISTS est_reservas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id uuid NOT NULL REFERENCES est_itens(id),
  local_id uuid NOT NULL REFERENCES est_locais(id),
  quantidade numeric(14,3) NOT NULL CHECK (quantidade > 0),
  requisicao_item_id uuid NOT NULL UNIQUE REFERENCES cmp_requisicao_itens(id),
  status text NOT NULL DEFAULT 'ativa' CHECK (status IN ('ativa', 'entregue', 'cancelada')),
  movimento_id uuid REFERENCES est_movimentos(id),
  criado_em timestamptz NOT NULL DEFAULT now(),
  baixada_em timestamptz,
  baixada_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  recebido_por text CHECK (recebido_por IS NULL OR length(recebido_por) <= 120)
);
CREATE INDEX IF NOT EXISTS est_reservas_item_local_idx ON est_reservas (item_id, local_id) WHERE status = 'ativa';

CREATE TABLE IF NOT EXISTS cmp_requisicao_historico (
  id bigserial PRIMARY KEY,
  requisicao_id uuid NOT NULL REFERENCES cmp_requisicoes(id) ON DELETE CASCADE,
  acao text NOT NULL,
  de_status text,
  para_status text,
  motivo text CHECK (motivo IS NULL OR length(motivo) <= 1000),
  detalhes jsonb NOT NULL DEFAULT '{}',
  usuario_id uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cmp_requisicao_historico_idx ON cmp_requisicao_historico (requisicao_id, id);

CREATE TABLE IF NOT EXISTS cmp_requisicao_anexos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  requisicao_id uuid NOT NULL REFERENCES cmp_requisicoes(id) ON DELETE CASCADE,
  nome text NOT NULL CHECK (length(nome) BETWEEN 1 AND 200),
  mime text NOT NULL,
  tamanho integer NOT NULL CHECK (tamanho > 0 AND tamanho <= 3145728),
  conteudo bytea NOT NULL,
  enviado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now()
);

-- Alçadas de aprovação (configuráveis): por perfil ou por usuário, com teto de valor e, se quiser, por centro de custo.
CREATE TABLE IF NOT EXISTS cmp_alcadas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL CHECK (length(nome) BETWEEN 2 AND 80),
  perfil text,
  usuario_id uuid REFERENCES usuarios(id) ON DELETE CASCADE,
  valor_maximo numeric(14,2) CHECK (valor_maximo IS NULL OR valor_maximo >= 0),
  centro_custo_id uuid REFERENCES centros_custo(id) ON DELETE CASCADE,
  ativo boolean NOT NULL DEFAULT true,
  criado_em timestamptz NOT NULL DEFAULT now(),
  CHECK ((perfil IS NULL) <> (usuario_id IS NULL))
);
INSERT INTO cmp_alcadas (nome, perfil, valor_maximo)
SELECT * FROM (VALUES ('Executivo de futebol até R$ 10 mil', 'executivo', 10000.00::numeric), ('Presidência sem limite', 'presidencia', NULL::numeric)) x(nome, perfil, valor_maximo)
WHERE NOT EXISTS (SELECT 1 FROM cmp_alcadas);

INSERT INTO pendencias_configuracao (chave, titulo, descricao, area) VALUES
  ('alcadas_compras', 'Confirmar as alçadas de aprovação de compras',
   'Valores provisórios: executivo de futebol aprova requisições de compra até R$ 10 mil e a presidência sem limite. Confirme ou ajuste em Configurações > Alçadas de compras.', 'compras')
ON CONFLICT (chave) DO NOTHING;
