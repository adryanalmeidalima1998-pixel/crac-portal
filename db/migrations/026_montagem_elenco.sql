-- Montagem do elenco: estimativa do custo mensal do elenco por posição (salário, moradia e comissão de cada vaga),
-- sem nomes de atletas. Cada cenário é editável pelo executivo e vira PDF para a presidência.

CREATE TABLE IF NOT EXISTS fut_montagens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL CHECK (length(nome) BETWEEN 2 AND 100),
  temporada integer NOT NULL CHECK (temporada BETWEEN 2000 AND 2100),
  formacao text NOT NULL DEFAULT '4-2-3-1' CHECK (formacao IN ('4-2-3-1')),
  meses integer CHECK (meses IS NULL OR meses BETWEEN 1 AND 24),     -- duração prevista dos contratos, para a projeção
  observacao text CHECK (observacao IS NULL OR length(observacao) <= 2000),
  versao integer NOT NULL DEFAULT 1,                                  -- trava de edição simultânea
  arquivado boolean NOT NULL DEFAULT false,
  criado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  chave_envio uuid UNIQUE
);

CREATE TABLE IF NOT EXISTS fut_montagem_vagas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  montagem_id uuid NOT NULL REFERENCES fut_montagens(id) ON DELETE CASCADE,
  posicao text NOT NULL CHECK (posicao IN ('GOL', 'LD', 'ZD', 'ZE', 'LE', 'VOL1', 'VOL2', 'ED', 'MEI', 'EE', 'CA')),
  papel text NOT NULL CHECK (papel IN ('titular', 'reserva', 'terceiro', 'base')),
  ordem integer NOT NULL CHECK (ordem BETWEEN 1 AND 9),
  salario numeric(12,2) NOT NULL DEFAULT 0 CHECK (salario >= 0),
  moradia numeric(12,2) NOT NULL DEFAULT 0 CHECK (moradia >= 0),
  comissao numeric(12,2) NOT NULL DEFAULT 0 CHECK (comissao >= 0),
  observacao text CHECK (observacao IS NULL OR length(observacao) <= 200),
  UNIQUE (montagem_id, posicao, ordem)
);
CREATE INDEX IF NOT EXISTS fut_montagem_vagas_montagem_idx ON fut_montagem_vagas (montagem_id);

-- Estimativa inicial enviada pelo executivo (planilha "Montagem de elenco", dez/2026), na temporada atual.
DO $$
DECLARE m uuid; t integer;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM fut_montagens) THEN
    SELECT COALESCE((SELECT ano FROM cfg_temporadas WHERE atual), 2027) INTO t;
    INSERT INTO fut_montagens (nome, temporada, observacao)
      VALUES ('Estimativa inicial do elenco', t, 'Valores da planilha de montagem de elenco (dez/2026). Moradia e comissão ainda não estimadas.')
      RETURNING id INTO m;
    INSERT INTO fut_montagem_vagas (montagem_id, posicao, papel, ordem, salario) VALUES
      (m, 'GOL', 'titular', 1, 15000), (m, 'GOL', 'reserva', 2, 12000), (m, 'GOL', 'terceiro', 3, 7000),
      (m, 'LD', 'titular', 1, 8000), (m, 'LD', 'reserva', 2, 5000),
      (m, 'ZD', 'titular', 1, 10000), (m, 'ZD', 'reserva', 2, 8000),
      (m, 'ZE', 'titular', 1, 5000), (m, 'ZE', 'reserva', 2, 0),
      (m, 'LE', 'titular', 1, 8000), (m, 'LE', 'reserva', 2, 5000),
      (m, 'VOL1', 'titular', 1, 12000), (m, 'VOL1', 'reserva', 2, 8000),
      (m, 'VOL2', 'titular', 1, 10000), (m, 'VOL2', 'reserva', 2, 8000),
      (m, 'ED', 'titular', 1, 15000), (m, 'ED', 'reserva', 2, 10000),
      (m, 'MEI', 'titular', 1, 15000), (m, 'MEI', 'reserva', 2, 10000),
      (m, 'EE', 'titular', 1, 12000), (m, 'EE', 'reserva', 2, 8000),
      (m, 'CA', 'titular', 1, 20000), (m, 'CA', 'reserva', 2, 15000);
  END IF;
END $$;
