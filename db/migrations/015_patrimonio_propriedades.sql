-- Etapa 7 do ERP: CRAC Propriedades (imóveis e espaços, documentos, locações ligadas ao contrato do Jurídico),
-- bens móveis vinculados a imóveis e espaços, e ordens de manutenção ligadas à requisição de compra.
-- Incremental e idempotente. Não cria entidade nova: a organização real da CRAC Propriedades continua pendente.

-- Locação com o clube como locatário (paga o aluguel). A locação "locacao" já existente é a do clube como locador.
INSERT INTO jur_tipos (codigo, nome, financeiro, condicao_ativacao, modulo, papel_clube, papel_parte) VALUES
  ('locacao_locatario', 'Locação de imóvel', 'pagar', 'inicio_vigencia', 'patrimonio', 'Locatário', 'Locador')
ON CONFLICT (codigo) DO NOTHING;

-- Parâmetros da CRAC Propriedades (uma linha). A parte contratante das locações vem da entidade configurada aqui.
CREATE TABLE IF NOT EXISTS pat_parametros (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  -- a_confirmar: o clube ainda não decidiu; operacao_interna: área do clube; entidade_propria: pessoa jurídica separada.
  organizacao text NOT NULL DEFAULT 'a_confirmar' CHECK (organizacao IN ('a_confirmar', 'operacao_interna', 'entidade_propria')),
  entidade_id uuid REFERENCES entidades(id),
  dias_alerta_documento integer NOT NULL DEFAULT 60 CHECK (dias_alerta_documento BETWEEN 1 AND 365),
  dias_alerta_locacao integer NOT NULL DEFAULT 90 CHECK (dias_alerta_locacao BETWEEN 1 AND 365),
  atualizado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
INSERT INTO pat_parametros (id, entidade_id)
SELECT true, (SELECT id FROM entidades WHERE nome_curto = 'CRAC')
ON CONFLICT (id) DO NOTHING;

-- Códigos sem ano (IM-0001, BP-0001) usam a mesma tabela de sequências com ano 0.
CREATE TABLE IF NOT EXISTS pat_imoveis (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo text NOT NULL UNIQUE,
  entidade_id uuid NOT NULL REFERENCES entidades(id),
  -- Espaço: parte de um imóvel (vestiário, sala, loja, campo). Imóvel: sem pai.
  imovel_pai_id uuid REFERENCES pat_imoveis(id),
  nome text NOT NULL CHECK (length(nome) BETWEEN 2 AND 120),
  categoria text NOT NULL CHECK (categoria IN ('estadio', 'centro_treinamento', 'sede', 'alojamento', 'loja', 'sala', 'campo', 'estacionamento', 'terreno', 'outro')),
  tipo_vinculo text NOT NULL CHECK (tipo_vinculo IN ('proprio', 'locado_de_terceiro', 'cedido', 'comodato')),
  proprietario_id uuid REFERENCES parceiros(id),
  responsavel_id uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  endereco text CHECK (endereco IS NULL OR length(endereco) <= 300),
  cidade text CHECK (cidade IS NULL OR length(cidade) <= 80),
  uf text CHECK (uf IS NULL OR uf ~ '^[A-Z]{2}$'),
  cep text CHECK (cep IS NULL OR cep ~ '^[0-9]{8}$'),
  matricula text CHECK (matricula IS NULL OR length(matricula) <= 80),
  area_m2 numeric(12,2) CHECK (area_m2 IS NULL OR area_m2 > 0),
  situacao text NOT NULL DEFAULT 'em_uso' CHECK (situacao IN ('em_uso', 'disponivel', 'em_reforma', 'interditado', 'desativado')),
  observacoes text CHECK (observacoes IS NULL OR length(observacoes) <= 2000),
  chave_envio uuid NOT NULL UNIQUE,
  criado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  CHECK (imovel_pai_id IS NULL OR imovel_pai_id <> id),
  -- Imóvel de terceiro (locado, cedido, comodato) precisa do proprietário no cadastro de parceiros.
  CHECK (tipo_vinculo = 'proprio' OR proprietario_id IS NOT NULL OR imovel_pai_id IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS pat_imoveis_pai_idx ON pat_imoveis (imovel_pai_id);
CREATE INDEX IF NOT EXISTS pat_imoveis_entidade_idx ON pat_imoveis (entidade_id);

-- Documentos do imóvel. Renovar = novo documento que substitui o anterior (o anterior para de alertar).
CREATE TABLE IF NOT EXISTS pat_documentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  imovel_id uuid NOT NULL REFERENCES pat_imoveis(id),
  tipo text NOT NULL CHECK (tipo IN ('escritura', 'matricula', 'iptu', 'alvara', 'avcb', 'habite_se', 'laudo', 'seguro', 'licenca_ambiental', 'outro')),
  descricao text CHECK (descricao IS NULL OR length(descricao) <= 300),
  numero text CHECK (numero IS NULL OR length(numero) <= 80),
  emissao date,
  validade date,
  arquivo bytea,
  arquivo_nome text CHECK (arquivo_nome IS NULL OR length(arquivo_nome) <= 200),
  mime text,
  tamanho integer CHECK (tamanho IS NULL OR (tamanho > 0 AND tamanho <= 5242880)),
  substituido_por uuid REFERENCES pat_documentos(id),
  chave_envio uuid NOT NULL UNIQUE,
  criado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  CHECK (validade IS NULL OR emissao IS NULL OR validade >= emissao),
  CHECK ((arquivo IS NULL) = (arquivo_nome IS NULL))
);
CREATE INDEX IF NOT EXISTS pat_documentos_imovel_idx ON pat_documentos (imovel_id);
CREATE UNIQUE INDEX IF NOT EXISTS pat_documentos_substituido_unico ON pat_documentos (substituido_por) WHERE substituido_por IS NOT NULL;

-- Locação = imóvel + contrato do Jurídico. A direção (a pagar ou a receber) é a do tipo de contrato.
CREATE TABLE IF NOT EXISTS pat_locacoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  imovel_id uuid NOT NULL REFERENCES pat_imoveis(id),
  contrato_id uuid NOT NULL UNIQUE REFERENCES jur_contratos(id),
  papel text NOT NULL CHECK (papel IN ('locador', 'locatario')),
  criado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS pat_locacoes_imovel_idx ON pat_locacoes (imovel_id);

-- Bens móveis (Patrimônio > Bens), no imóvel ou espaço onde estão.
CREATE TABLE IF NOT EXISTS pat_bens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo text NOT NULL UNIQUE,
  plaqueta text UNIQUE CHECK (plaqueta IS NULL OR plaqueta ~ '^[0-9A-Z./-]{1,30}$'),
  entidade_id uuid NOT NULL REFERENCES entidades(id),
  descricao text NOT NULL CHECK (length(descricao) BETWEEN 2 AND 200),
  categoria text NOT NULL CHECK (categoria IN ('mobiliario', 'academia', 'eletronico', 'informatica', 'veiculo', 'campo', 'cozinha', 'medico', 'outro')),
  marca text CHECK (marca IS NULL OR length(marca) <= 80),
  modelo text CHECK (modelo IS NULL OR length(modelo) <= 80),
  numero_serie text CHECK (numero_serie IS NULL OR length(numero_serie) <= 80),
  imovel_id uuid REFERENCES pat_imoveis(id),
  responsavel_id uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  data_aquisicao date,
  valor_aquisicao numeric(14,2) CHECK (valor_aquisicao IS NULL OR valor_aquisicao >= 0),
  situacao text NOT NULL DEFAULT 'em_uso' CHECK (situacao IN ('em_uso', 'em_manutencao', 'guardado', 'baixado')),
  motivo_baixa text CHECK (motivo_baixa IS NULL OR length(motivo_baixa) <= 500),
  observacoes text CHECK (observacoes IS NULL OR length(observacoes) <= 2000),
  chave_envio uuid NOT NULL UNIQUE,
  criado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  CHECK ((situacao = 'baixado') = (motivo_baixa IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS pat_bens_imovel_idx ON pat_bens (imovel_id);

-- Transferências de local do bem: nada é apagado.
CREATE TABLE IF NOT EXISTS pat_bem_movimentos (
  id bigserial PRIMARY KEY,
  bem_id uuid NOT NULL REFERENCES pat_bens(id),
  de_imovel_id uuid REFERENCES pat_imoveis(id),
  para_imovel_id uuid REFERENCES pat_imoveis(id),
  motivo text CHECK (motivo IS NULL OR length(motivo) <= 500),
  chave uuid UNIQUE,
  usuario_id uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now()
);

-- Ordens de manutenção (OM-2026-0001), de um imóvel/espaço ou de um bem.
CREATE TABLE IF NOT EXISTS pat_manutencoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  numero text NOT NULL UNIQUE,
  entidade_id uuid NOT NULL REFERENCES entidades(id),
  imovel_id uuid REFERENCES pat_imoveis(id),
  bem_id uuid REFERENCES pat_bens(id),
  titulo text NOT NULL CHECK (length(titulo) BETWEEN 3 AND 160),
  descricao text CHECK (descricao IS NULL OR length(descricao) <= 4000),
  tipo text NOT NULL DEFAULT 'corretiva' CHECK (tipo IN ('corretiva', 'preventiva', 'melhoria')),
  prioridade text NOT NULL DEFAULT 'normal' CHECK (prioridade IN ('baixa', 'normal', 'alta', 'urgente')),
  responsavel_id uuid NOT NULL REFERENCES usuarios(id),
  situacao text NOT NULL DEFAULT 'aberta' CHECK (situacao IN ('aberta', 'em_andamento', 'aguardando_compra', 'concluida', 'cancelada')),
  prazo date NOT NULL,
  custo_previsto numeric(14,2) NOT NULL DEFAULT 0 CHECK (custo_previsto >= 0),
  solucao text CHECK (solucao IS NULL OR length(solucao) <= 4000),
  concluida_em date,
  motivo_cancelamento text CHECK (motivo_cancelamento IS NULL OR length(motivo_cancelamento) <= 500),
  chave_envio uuid NOT NULL UNIQUE,
  criado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  CHECK (imovel_id IS NOT NULL OR bem_id IS NOT NULL),
  CHECK ((situacao = 'concluida') = (concluida_em IS NOT NULL)),
  CHECK ((situacao = 'cancelada') = (motivo_cancelamento IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS pat_manutencoes_situacao_idx ON pat_manutencoes (situacao, prazo);
CREATE INDEX IF NOT EXISTS pat_manutencoes_imovel_idx ON pat_manutencoes (imovel_id);
CREATE INDEX IF NOT EXISTS pat_manutencoes_bem_idx ON pat_manutencoes (bem_id);

-- Requisição de compra relacionada: cada requisição serve a uma manutenção só.
CREATE TABLE IF NOT EXISTS pat_manutencao_requisicoes (
  manutencao_id uuid NOT NULL REFERENCES pat_manutencoes(id),
  requisicao_id uuid NOT NULL UNIQUE REFERENCES cmp_requisicoes(id),
  vinculado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  vinculado_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (manutencao_id, requisicao_id)
);

CREATE TABLE IF NOT EXISTS pat_historico (
  id bigserial PRIMARY KEY,
  alvo_tipo text NOT NULL CHECK (alvo_tipo IN ('imovel', 'bem', 'manutencao', 'documento', 'locacao', 'parametros')),
  alvo_id uuid,
  acao text NOT NULL,
  detalhes jsonb NOT NULL DEFAULT '{}',
  chave uuid UNIQUE,
  usuario_id uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS pat_historico_alvo_idx ON pat_historico (alvo_tipo, alvo_id, id);

-- A pendência da Etapa 1 continua: o portal usa a entidade configurada (CRAC) até o clube decidir.
UPDATE pendencias_configuracao SET descricao =
  'Confirmar se a CRAC Propriedades é uma operação interna do clube ou uma pessoa jurídica separada (CNPJ e contabilidade próprios). Enquanto isso, as locações saem em nome da entidade configurada em Patrimônio > Configuração (hoje, o CRAC). Ao confirmar, registre a decisão lá.'
WHERE chave = 'entidade_crac_propriedades' AND resolvida_em IS NULL;
