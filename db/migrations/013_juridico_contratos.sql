-- Etapa 5 do ERP: minutas, revisão jurídica e contratos, com versões, anexos, aditivos e distratos
-- ligados ao contrato inicial, e ativação financeira idempotente (parcelas reaproveitadas).
-- Gerar minuta NÃO cria conta a pagar ou a receber: isso só acontece na ativação. Incremental e idempotente.

ALTER TABLE usuarios DROP CONSTRAINT IF EXISTS usuarios_perfil_check;
ALTER TABLE usuarios ADD CONSTRAINT usuarios_perfil_check
  CHECK (perfil IN ('admin', 'presidencia', 'financeiro', 'executivo', 'saude', 'comissao', 'administrativo', 'compras', 'almoxarifado', 'juridico', 'comercial'));

-- Tipos de contrato: efeito financeiro, condição de ativação, regra do aditivo e o módulo onde o contrato aparece.
CREATE TABLE IF NOT EXISTS jur_tipos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo text NOT NULL UNIQUE CHECK (codigo ~ '^[a-z_]{3,30}$'),
  nome text NOT NULL CHECK (length(nome) BETWEEN 3 AND 80),
  financeiro text NOT NULL CHECK (financeiro IN ('receber', 'pagar', 'nenhum')),
  -- assinatura: ativa ao registrar a assinatura; inicio_vigencia: ativa quando assinado e a vigência começou; manual: o financeiro ativa.
  condicao_ativacao text NOT NULL CHECK (condicao_ativacao IN ('assinatura', 'inicio_vigencia', 'manual')),
  -- No aditivo: parcelas com pagamento ficam; as em aberto a partir da data de efeito são substituídas pelo novo cronograma.
  regra_aditivo text NOT NULL DEFAULT 'substituir_abertas' CHECK (regra_aditivo IN ('substituir_abertas', 'somar_novas')),
  modulo text NOT NULL CHECK (modulo IN ('comercial', 'patrimonio', 'futebol', 'administrativo')),
  papel_clube text NOT NULL CHECK (length(papel_clube) BETWEEN 3 AND 40),
  papel_parte text NOT NULL CHECK (length(papel_parte) BETWEEN 3 AND 40),
  natureza_id uuid REFERENCES categorias(id),
  centro_custo_id uuid REFERENCES centros_custo(id),
  ativo boolean NOT NULL DEFAULT true
);
INSERT INTO jur_tipos (codigo, nome, financeiro, condicao_ativacao, modulo, papel_clube, papel_parte) VALUES
  ('locacao', 'Locação de espaço', 'receber', 'inicio_vigencia', 'patrimonio', 'Locador', 'Locatário'),
  ('patrocinio', 'Patrocínio', 'receber', 'assinatura', 'comercial', 'Patrocinado', 'Patrocinador'),
  ('prestacao_servicos', 'Prestação de serviços', 'pagar', 'assinatura', 'administrativo', 'Contratante', 'Contratada'),
  ('imagem_atleta', 'Cessão de direito de imagem (atleta)', 'pagar', 'assinatura', 'futebol', 'Cessionário', 'Cedente')
ON CONFLICT (codigo) DO NOTHING;

-- Modelos de Word. "demonstracao" é gerado pelo portal e sai marcado para revisão; "juridico" é o arquivo aprovado.
CREATE TABLE IF NOT EXISTS jur_modelos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tipo_id uuid NOT NULL REFERENCES jur_tipos(id),
  origem text NOT NULL CHECK (origem IN ('demonstracao', 'juridico')),
  nome text NOT NULL CHECK (length(nome) BETWEEN 2 AND 160),
  versao integer NOT NULL CHECK (versao > 0),
  arquivo bytea NOT NULL,
  ativo boolean NOT NULL DEFAULT true,
  enviado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tipo_id, origem, versao)
);

CREATE TABLE IF NOT EXISTS jur_contratos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  numero text NOT NULL UNIQUE,
  especie text NOT NULL CHECK (especie IN ('contrato', 'aditivo', 'distrato')),
  contrato_pai_id uuid REFERENCES jur_contratos(id),
  tipo_id uuid NOT NULL REFERENCES jur_tipos(id),
  entidade_id uuid NOT NULL REFERENCES entidades(id),
  objeto text NOT NULL CHECK (length(objeto) BETWEEN 5 AND 4000),
  vigencia_inicio date NOT NULL,
  vigencia_fim date,
  data_efeito date,                       -- aditivo/distrato: a partir de quando vale
  valor_total numeric(14,2) NOT NULL DEFAULT 0 CHECK (valor_total >= 0),
  parcelas_qtd integer CHECK (parcelas_qtd IS NULL OR parcelas_qtd BETWEEN 1 AND 360),
  primeiro_vencimento date,
  intervalo_meses integer NOT NULL DEFAULT 1 CHECK (intervalo_meses IN (1, 2, 3, 6, 12)),
  forma_pagamento text CHECK (forma_pagamento IS NULL OR length(forma_pagamento) <= 300),
  reajuste text CHECK (reajuste IS NULL OR length(reajuste) <= 300),
  foro text CHECK (foro IS NULL OR length(foro) <= 120),
  clausulas_especificas text CHECK (clausulas_especificas IS NULL OR length(clausulas_especificas) <= 20000),
  natureza_id uuid REFERENCES categorias(id),
  centro_custo_id uuid REFERENCES centros_custo(id),
  status text NOT NULL DEFAULT 'rascunho' CHECK (status IN
    ('rascunho', 'em_revisao', 'revisado', 'aprovado', 'assinado', 'vigente', 'encerrado', 'distratado', 'cancelado')),
  versao_atual integer NOT NULL DEFAULT 0,
  versao_revisada integer,
  data_assinatura date,
  ativacao_situacao text NOT NULL DEFAULT 'nao_ativado' CHECK (ativacao_situacao IN ('nao_ativado', 'ativado', 'pendente_integracao', 'sem_financeiro')),
  ativado_em timestamptz,
  titulo_id uuid REFERENCES fin_titulos(id),
  criado_por uuid NOT NULL REFERENCES usuarios(id),
  chave_envio uuid NOT NULL UNIQUE,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  CHECK ((especie = 'contrato') = (contrato_pai_id IS NULL)),
  CHECK (vigencia_fim IS NULL OR vigencia_fim >= vigencia_inicio)
);
CREATE INDEX IF NOT EXISTS jur_contratos_pai_idx ON jur_contratos (contrato_pai_id);
CREATE INDEX IF NOT EXISTS jur_contratos_status_idx ON jur_contratos (status, tipo_id);

CREATE TABLE IF NOT EXISTS jur_partes (
  contrato_id uuid NOT NULL REFERENCES jur_contratos(id) ON DELETE CASCADE,
  ordem integer NOT NULL,
  parceiro_id uuid NOT NULL REFERENCES parceiros(id),
  papel text NOT NULL CHECK (length(papel) BETWEEN 3 AND 40),
  representante text CHECK (representante IS NULL OR length(representante) <= 160),
  PRIMARY KEY (contrato_id, ordem)
);

-- Cada geração da minuta é uma versão: os dados usados e o Word gerado ficam guardados.
CREATE TABLE IF NOT EXISTS jur_versoes (
  contrato_id uuid NOT NULL REFERENCES jur_contratos(id) ON DELETE CASCADE,
  versao integer NOT NULL CHECK (versao > 0),
  dados jsonb NOT NULL,
  modelo_id uuid REFERENCES jur_modelos(id),
  modelo_origem text NOT NULL CHECK (modelo_origem IN ('demonstracao', 'juridico')),
  docx bytea NOT NULL,
  comentario text CHECK (comentario IS NULL OR length(comentario) <= 1000),
  gerado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (contrato_id, versao)
);

-- Anexos não são apagados ao gerar nova versão: ficam com a versão em que entraram.
CREATE TABLE IF NOT EXISTS jur_anexos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contrato_id uuid NOT NULL REFERENCES jur_contratos(id) ON DELETE CASCADE,
  versao integer NOT NULL,
  nome text NOT NULL CHECK (length(nome) BETWEEN 1 AND 200),
  descricao text CHECK (descricao IS NULL OR length(descricao) <= 300),
  mime text NOT NULL,
  tamanho integer NOT NULL CHECK (tamanho > 0 AND tamanho <= 5242880),
  conteudo bytea NOT NULL,
  enviado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS jur_historico (
  id bigserial PRIMARY KEY,
  contrato_id uuid NOT NULL REFERENCES jur_contratos(id) ON DELETE CASCADE,
  acao text NOT NULL,
  de_status text,
  para_status text,
  versao integer,
  motivo text,
  detalhes jsonb NOT NULL DEFAULT '{}',
  chave uuid UNIQUE,
  usuario_id uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now()
);

-- Parcelas sabem que contrato (ou aditivo) as criou: reprocessar a ativação reaproveita em vez de duplicar.
ALTER TABLE fin_parcelas ADD COLUMN IF NOT EXISTS origem_contrato_id uuid REFERENCES jur_contratos(id);
CREATE INDEX IF NOT EXISTS fin_parcelas_origem_contrato_idx ON fin_parcelas (origem_contrato_id);
-- Um título ativo por contrato inicial.
CREATE UNIQUE INDEX IF NOT EXISTS fin_titulos_contrato_unico ON fin_titulos (origem_id)
  WHERE origem_tipo = 'contrato' AND cancelado_em IS NULL;

INSERT INTO pendencias_configuracao (chave, titulo, descricao, area) VALUES
  ('modelos_contrato', 'Enviar os modelos de Word aprovados pelo jurídico',
   'Enquanto não houver modelo aprovado, as minutas saem com o modelo de demonstração, marcado para revisão. Envie os arquivos em Jurídico > Modelos.', 'juridico'),
  ('regras_contrato', 'Confirmar as regras financeiras dos tipos de contrato',
   'Valores provisórios: locação ativa no início da vigência; patrocínio, serviços e imagem ativam na assinatura. No aditivo, parcelas com pagamento ficam e as em aberto a partir da data de efeito são substituídas. Confirme em Jurídico > Tipos de contrato.', 'juridico')
ON CONFLICT (chave) DO NOTHING;
