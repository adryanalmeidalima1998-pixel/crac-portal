-- Cópia integral das abas importadas (valores), para consulta.
-- Pode conter dados pessoais (CPF, PIX): só Administrador e Financeiro acessam.
CREATE TABLE planilha_abas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  importacao_id uuid NOT NULL REFERENCES importacoes(id) ON DELETE CASCADE,
  ordem integer NOT NULL,
  nome text NOT NULL,
  linhas jsonb NOT NULL
);
CREATE INDEX planilha_abas_imp_idx ON planilha_abas (importacao_id, ordem);

-- Premiação por jogo (aba BICHO).
CREATE TABLE plano_bicho (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ordem integer NOT NULL,
  jogo text,
  adversario text,
  local text,
  vitoria numeric(14,2),
  empate numeric(14,2),
  importacao_id uuid REFERENCES importacoes(id) ON DELETE CASCADE
);
