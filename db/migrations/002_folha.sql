-- Folha e custos mensais (planilha do clube) e estudo de custo da temporada.

CREATE TABLE folha_meses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  competencia date NOT NULL UNIQUE CHECK (extract(day FROM competencia) = 1),
  aba text NOT NULL,
  total_planilha numeric(14,2),
  avisos jsonb NOT NULL DEFAULT '[]'::jsonb,
  conferencias jsonb NOT NULL DEFAULT '[]'::jsonb,
  importacao_id uuid REFERENCES importacoes(id) ON DELETE CASCADE,
  criado_em timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE folha_itens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mes_id uuid NOT NULL REFERENCES folha_meses(id) ON DELETE CASCADE,
  grupo text NOT NULL CHECK (grupo IN ('Elenco', 'Prestadores permanentes', 'Comissão técnica', 'Outras despesas')),
  linha integer NOT NULL,
  ordem integer NOT NULL,
  nome text,
  funcao text,
  remuneracao numeric(14,2),
  componentes jsonb NOT NULL DEFAULT '{}'::jsonb,
  desconto numeric(14,2),
  antecipacao numeric(14,2),
  a_pagar numeric(14,2),
  trct numeric(14,2),
  multa_fgts numeric(14,2),
  outros jsonb NOT NULL DEFAULT '{}'::jsonb,
  contrato text,
  observacao text,
  fora_do_total boolean NOT NULL DEFAULT false
);
CREATE INDEX folha_itens_mes_idx ON folha_itens (mes_id, grupo, ordem);

CREATE TABLE folha_entradas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mes_id uuid NOT NULL REFERENCES folha_meses(id) ON DELETE CASCADE,
  linha integer NOT NULL,
  descricao text NOT NULL,
  valor numeric(14,2) NOT NULL
);
CREATE INDEX folha_entradas_mes_idx ON folha_entradas (mes_id);

CREATE TABLE plano_temporada (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bloco text NOT NULL CHECK (bloco IN ('Prestadores permanentes', 'Comissão técnica', 'Elenco')),
  linha integer NOT NULL,
  funcao text NOT NULL,
  salario numeric(14,2) NOT NULL CHECK (salario >= 0),
  insalubridade_pct numeric(6,2) NOT NULL DEFAULT 0,
  quantidade integer NOT NULL DEFAULT 1 CHECK (quantidade > 0),
  bdi_pct numeric(6,2),
  observacao text,
  importacao_id uuid REFERENCES importacoes(id) ON DELETE CASCADE
);
