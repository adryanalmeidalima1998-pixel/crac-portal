-- Etapa 8 do ERP: Saúde e Performance > Nutrição. Cardápios com fichas de preparo, operação da Cozinha e
-- Refeitório ligada ao Estoque (transferência do almoxarifado, requisição pelo que falta, baixa pelo consumo
-- real), acompanhamento nutricional individual e suplementação com dispensação. Incremental e idempotente.

ALTER TABLE usuarios DROP CONSTRAINT IF EXISTS usuarios_perfil_check;
ALTER TABLE usuarios ADD CONSTRAINT usuarios_perfil_check CHECK (perfil IN
  ('admin', 'presidencia', 'financeiro', 'executivo', 'saude', 'comissao', 'administrativo', 'compras', 'almoxarifado', 'juridico', 'comercial', 'nutricao', 'cozinha'));

-- ---------------------------------------------------------------- estoque: transferência entre locais
-- Saída no local de origem e entrada no destino, na mesma transação, apontando uma para a outra.
ALTER TABLE est_movimentos DROP CONSTRAINT IF EXISTS est_movimentos_origem_tipo_check;
ALTER TABLE est_movimentos ADD CONSTRAINT est_movimentos_origem_tipo_check CHECK (origem_tipo IN (
  'saldo_inicial', 'inventario', 'entrega_requisicao', 'recebimento_compra', 'avulso', 'doacao', 'devolucao', 'baixa', 'estorno', 'transferencia'));
ALTER TABLE est_movimentos ADD COLUMN IF NOT EXISTS par_id uuid REFERENCES est_movimentos(id);
CREATE INDEX IF NOT EXISTS est_movimentos_par_idx ON est_movimentos (par_id);

-- ---------------------------------------------------------------- parâmetros
CREATE TABLE IF NOT EXISTS nut_parametros (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  local_cozinha_id uuid REFERENCES est_locais(id),
  local_almoxarifado_id uuid REFERENCES est_locais(id),
  local_suplementos_id uuid REFERENCES est_locais(id),
  -- Centro de custo da alimentação (cadastrado pelo clube): destino das baixas da cozinha e das requisições de insumos.
  centro_custo_id uuid REFERENCES centros_custo(id),
  atualizado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
INSERT INTO nut_parametros (id, local_cozinha_id, local_almoxarifado_id, local_suplementos_id)
SELECT true, (SELECT id FROM est_locais WHERE nome = 'Cozinha e refeitório'), (SELECT id FROM est_locais WHERE nome = 'Almoxarifado'),
       (SELECT id FROM est_locais WHERE nome = 'Departamento médico')
ON CONFLICT (id) DO NOTHING;

-- ---------------------------------------------------------------- fichas de preparo
CREATE TABLE IF NOT EXISTS nut_fichas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL UNIQUE CHECK (length(nome) BETWEEN 2 AND 120),
  categoria text NOT NULL CHECK (categoria IN ('prato_principal', 'guarnicao', 'acompanhamento', 'salada', 'sobremesa', 'bebida', 'lanche', 'outro')),
  rendimento_porcoes numeric(10,2) NOT NULL CHECK (rendimento_porcoes > 0),
  porcao_g numeric(10,2) CHECK (porcao_g IS NULL OR porcao_g > 0),
  modo_preparo text CHECK (modo_preparo IS NULL OR length(modo_preparo) <= 8000),
  ativo boolean NOT NULL DEFAULT true,
  criado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
-- Ingrediente: item do catálogo do Estoque, com a quantidade para o rendimento da ficha na unidade escolhida
-- (convertida para a unidade do item: g -> kg, ml -> l).
CREATE TABLE IF NOT EXISTS nut_ficha_ingredientes (
  ficha_id uuid NOT NULL REFERENCES nut_fichas(id) ON DELETE CASCADE,
  ordem integer NOT NULL CHECK (ordem BETWEEN 1 AND 100),
  item_id uuid NOT NULL REFERENCES est_itens(id),
  quantidade numeric(14,3) NOT NULL CHECK (quantidade > 0),
  unidade text NOT NULL CHECK (length(unidade) BETWEEN 1 AND 10),
  observacao text CHECK (observacao IS NULL OR length(observacao) <= 200),
  PRIMARY KEY (ficha_id, ordem)
);

-- ---------------------------------------------------------------- cardápios e refeições
CREATE TABLE IF NOT EXISTS nut_cardapios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  data date NOT NULL,
  publico text NOT NULL CHECK (publico IN ('profissional', 'base', 'comissao', 'funcionarios', 'geral')),
  status text NOT NULL DEFAULT 'rascunho' CHECK (status IN ('rascunho', 'publicado', 'cancelado')),
  observacao text CHECK (observacao IS NULL OR length(observacao) <= 1000),
  publicado_em timestamptz,
  publicado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  chave_envio uuid NOT NULL UNIQUE,
  criado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS nut_cardapios_data_publico ON nut_cardapios (data, publico) WHERE status <> 'cancelado';

CREATE TABLE IF NOT EXISTS nut_refeicoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cardapio_id uuid NOT NULL REFERENCES nut_cardapios(id) ON DELETE CASCADE,
  tipo text NOT NULL CHECK (tipo IN ('cafe', 'almoco', 'lanche', 'jantar', 'ceia', 'pre_treino', 'pos_treino')),
  horario time,
  porcoes_previstas integer NOT NULL CHECK (porcoes_previstas BETWEEN 1 AND 5000),
  UNIQUE (cardapio_id, tipo)
);
CREATE TABLE IF NOT EXISTS nut_refeicao_preparos (
  refeicao_id uuid NOT NULL REFERENCES nut_refeicoes(id) ON DELETE CASCADE,
  ficha_id uuid NOT NULL REFERENCES nut_fichas(id),
  porcoes integer NOT NULL CHECK (porcoes BETWEEN 1 AND 5000),
  PRIMARY KEY (refeicao_id, ficha_id)
);

-- Requisições abertas pela cozinha para um dia (pelo saldo que falta), para não pedir duas vezes.
CREATE TABLE IF NOT EXISTS nut_requisicoes (
  data date NOT NULL,
  requisicao_id uuid NOT NULL UNIQUE REFERENCES cmp_requisicoes(id),
  criado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (data, requisicao_id)
);

-- ---------------------------------------------------------------- produção (confirmação do preparo)
-- Uma confirmação válida por refeição. Estornar desfaz as baixas (movimentos opostos) e libera nova confirmação.
CREATE TABLE IF NOT EXISTS nut_producoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  refeicao_id uuid NOT NULL REFERENCES nut_refeicoes(id),
  porcoes_servidas integer NOT NULL CHECK (porcoes_servidas BETWEEN 0 AND 5000),
  sobra_porcoes integer NOT NULL DEFAULT 0 CHECK (sobra_porcoes BETWEEN 0 AND 5000),
  sobra_destino text CHECK (sobra_destino IS NULL OR sobra_destino IN ('reaproveitada', 'doada', 'descartada')),
  descarte_kg numeric(10,3) NOT NULL DEFAULT 0 CHECK (descarte_kg >= 0),
  observacao text CHECK (observacao IS NULL OR length(observacao) <= 1000),
  chave uuid NOT NULL UNIQUE,
  confirmado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  confirmado_em timestamptz NOT NULL DEFAULT now(),
  estornada_em timestamptz,
  estornada_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  motivo_estorno text CHECK (motivo_estorno IS NULL OR length(motivo_estorno) <= 500),
  CHECK ((estornada_em IS NULL) = (motivo_estorno IS NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS nut_producoes_uma_valida ON nut_producoes (refeicao_id) WHERE estornada_em IS NULL;

-- Por ingrediente: previsto (ficha x porções), consumo real (baixa "consumo") e perda de insumo (baixa "perda"),
-- quantidades separadas: a perda não está dentro do consumo, então nada é baixado duas vezes.
CREATE TABLE IF NOT EXISTS nut_producao_itens (
  producao_id uuid NOT NULL REFERENCES nut_producoes(id) ON DELETE CASCADE,
  item_id uuid NOT NULL REFERENCES est_itens(id),
  previsto numeric(14,3) NOT NULL DEFAULT 0,
  consumo numeric(14,3) NOT NULL DEFAULT 0 CHECK (consumo >= 0),
  perda numeric(14,3) NOT NULL DEFAULT 0 CHECK (perda >= 0),
  custo numeric(14,2),
  movimento_consumo_id uuid REFERENCES est_movimentos(id),
  movimento_perda_id uuid REFERENCES est_movimentos(id),
  PRIMARY KEY (producao_id, item_id)
);

CREATE TABLE IF NOT EXISTS nut_historico (
  id bigserial PRIMARY KEY,
  alvo_tipo text NOT NULL CHECK (alvo_tipo IN ('ficha', 'cardapio', 'refeicao', 'producao', 'abastecimento', 'atleta', 'dispensacao', 'parametros')),
  alvo_id text,
  acao text NOT NULL,
  detalhes jsonb NOT NULL DEFAULT '{}',
  chave uuid UNIQUE,
  usuario_id uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS nut_historico_alvo_idx ON nut_historico (alvo_tipo, alvo_id, id);

-- ---------------------------------------------------------------- acompanhamento nutricional (dados individuais)
CREATE TABLE IF NOT EXISTS nut_avaliacoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  atleta_id integer NOT NULL REFERENCES squad(id),
  data date NOT NULL,
  peso_kg numeric(5,1) CHECK (peso_kg IS NULL OR peso_kg BETWEEN 30 AND 200),
  estatura_cm numeric(5,1) CHECK (estatura_cm IS NULL OR estatura_cm BETWEEN 120 AND 230),
  gordura_pct numeric(4,1) CHECK (gordura_pct IS NULL OR gordura_pct BETWEEN 2 AND 50),
  massa_magra_kg numeric(5,1) CHECK (massa_magra_kg IS NULL OR massa_magra_kg BETWEEN 20 AND 150),
  massa_muscular_kg numeric(5,1) CHECK (massa_muscular_kg IS NULL OR massa_muscular_kg BETWEEN 10 AND 120),
  soma_dobras_mm numeric(5,1) CHECK (soma_dobras_mm IS NULL OR soma_dobras_mm BETWEEN 10 AND 400),
  metodo text CHECK (metodo IS NULL OR metodo IN ('dobras', 'bioimpedancia', 'dexa', 'outro')),
  observacao text CHECK (observacao IS NULL OR length(observacao) <= 2000),
  chave_envio uuid NOT NULL UNIQUE,
  criado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS nut_avaliacoes_atleta_idx ON nut_avaliacoes (atleta_id, data);

CREATE TABLE IF NOT EXISTS nut_planos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  atleta_id integer NOT NULL REFERENCES squad(id),
  inicio date NOT NULL,
  fim date,
  objetivo text NOT NULL CHECK (objetivo IN ('manutencao', 'ganho_massa', 'reducao_gordura', 'recuperacao', 'outro')),
  kcal integer CHECK (kcal IS NULL OR kcal BETWEEN 800 AND 8000),
  proteina_g integer CHECK (proteina_g IS NULL OR proteina_g BETWEEN 0 AND 600),
  carboidrato_g integer CHECK (carboidrato_g IS NULL OR carboidrato_g BETWEEN 0 AND 1500),
  gordura_g integer CHECK (gordura_g IS NULL OR gordura_g BETWEEN 0 AND 400),
  hidratacao_ml integer CHECK (hidratacao_ml IS NULL OR hidratacao_ml BETWEEN 0 AND 10000),
  orientacoes text CHECK (orientacoes IS NULL OR length(orientacoes) <= 8000),
  status text NOT NULL DEFAULT 'ativo' CHECK (status IN ('ativo', 'encerrado')),
  chave_envio uuid NOT NULL UNIQUE,
  criado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  CHECK (fim IS NULL OR fim >= inicio)
);
CREATE UNIQUE INDEX IF NOT EXISTS nut_planos_um_ativo ON nut_planos (atleta_id) WHERE status = 'ativo';

-- Hidratação: peso antes e depois do treino ou jogo, ingestão e urina. Perda % e taxa de sudorese são calculadas.
CREATE TABLE IF NOT EXISTS nut_hidratacao (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  atleta_id integer NOT NULL REFERENCES squad(id),
  data date NOT NULL,
  sessao text NOT NULL CHECK (sessao IN ('treino', 'jogo', 'outro')),
  duracao_min integer NOT NULL CHECK (duracao_min BETWEEN 1 AND 600),
  peso_pre_kg numeric(5,2) NOT NULL CHECK (peso_pre_kg BETWEEN 30 AND 200),
  peso_pos_kg numeric(5,2) NOT NULL CHECK (peso_pos_kg BETWEEN 30 AND 200),
  ingestao_ml integer NOT NULL DEFAULT 0 CHECK (ingestao_ml BETWEEN 0 AND 10000),
  urina_ml integer NOT NULL DEFAULT 0 CHECK (urina_ml BETWEEN 0 AND 5000),
  cor_urina integer CHECK (cor_urina IS NULL OR cor_urina BETWEEN 1 AND 8),
  observacao text CHECK (observacao IS NULL OR length(observacao) <= 1000),
  chave_envio uuid NOT NULL UNIQUE,
  criado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS nut_hidratacao_atleta_idx ON nut_hidratacao (atleta_id, data);

-- ---------------------------------------------------------------- suplementação
-- Dispensação: prescrita pela nutrição; a baixa do estoque só acontece quando a entrega é confirmada.
CREATE TABLE IF NOT EXISTS nut_dispensacoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  numero text NOT NULL UNIQUE,
  atleta_id integer NOT NULL REFERENCES squad(id),
  item_id uuid NOT NULL REFERENCES est_itens(id),
  local_id uuid NOT NULL REFERENCES est_locais(id),
  quantidade numeric(14,3) NOT NULL CHECK (quantidade > 0),
  posologia text CHECK (posologia IS NULL OR length(posologia) <= 300),
  status text NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente', 'entregue', 'cancelada')),
  lote text CHECK (lote IS NULL OR length(lote) <= 40),
  movimento_id uuid UNIQUE REFERENCES est_movimentos(id),
  entregue_em timestamptz,
  entregue_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  recebido_por text CHECK (recebido_por IS NULL OR length(recebido_por) <= 120),
  motivo_cancelamento text CHECK (motivo_cancelamento IS NULL OR length(motivo_cancelamento) <= 500),
  chave_envio uuid NOT NULL UNIQUE,
  criado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  CHECK ((status = 'entregue') = (movimento_id IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS nut_dispensacoes_atleta_idx ON nut_dispensacoes (atleta_id, status);

INSERT INTO pendencias_configuracao (chave, titulo, descricao, area) VALUES
  ('centro_alimentacao', 'Informar o centro de custo da alimentação',
   'A baixa da cozinha e as requisições de insumos usam o centro de custo da alimentação. Cadastre-o em Configurações > Centros de custo e escolha em Saúde e Performance > Nutrição > Configuração.', 'configuracoes')
ON CONFLICT (chave) DO NOTHING;
