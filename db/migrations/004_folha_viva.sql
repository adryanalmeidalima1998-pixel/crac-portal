-- A folha passa a ser mantida no portal: meses criados aqui, edição de linhas e fechamento.
ALTER TABLE folha_meses
  ADD COLUMN origem text NOT NULL DEFAULT 'planilha' CHECK (origem IN ('planilha', 'portal')),
  ADD COLUMN fechado boolean NOT NULL DEFAULT false,
  ADD COLUMN fechado_em timestamptz,
  ADD COLUMN fechado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  ADD COLUMN atualizado_em timestamptz NOT NULL DEFAULT now();

-- Meses criados no portal não vêm de uma aba.
ALTER TABLE folha_meses ALTER COLUMN aba DROP NOT NULL;

ALTER TABLE folha_itens
  ADD COLUMN atualizado_em timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN atualizado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL;
