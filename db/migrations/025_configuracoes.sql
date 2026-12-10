-- Etapa 17: administração do portal. Temporadas do clube (a atual alimenta o futebol, o comercial e os títulos),
-- pendências de definição que faltavam e índices da auditoria. Incremental e idempotente.
-- (Alçadas e modelos jurídicos já têm pendência própria: alcadas_compras e modelos_contrato.)
-- Numeração 021 a 024 fica reservada para as Etapas 13 a 16.

CREATE TABLE IF NOT EXISTS cfg_temporadas (
  ano integer PRIMARY KEY CHECK (ano BETWEEN 2000 AND 2100),
  nome text NOT NULL CHECK (length(nome) BETWEEN 2 AND 60),
  inicio date NOT NULL,
  fim date NOT NULL,
  atual boolean NOT NULL DEFAULT false,
  atualizado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  CHECK (fim > inicio)
);
CREATE UNIQUE INDEX IF NOT EXISTS cfg_temporadas_uma_atual ON cfg_temporadas (atual) WHERE atual;

-- Temporadas já usadas nos vínculos do futebol, mais a do calendário atual. A atual é a do elenco (2027 desde a
-- Etapa 9: a pré-temporada começa em novembro); quem decide muda em Configurações > Temporadas.
INSERT INTO cfg_temporadas (ano, nome, inicio, fim)
SELECT t, 'Temporada ' || t, make_date(t - 1, 11, 1), make_date(t, 10, 31)
FROM (SELECT DISTINCT temporada t FROM fut_vinculos UNION SELECT 2026 UNION SELECT 2027) x
ON CONFLICT (ano) DO NOTHING;
UPDATE cfg_temporadas SET atual = true WHERE ano = 2027 AND NOT EXISTS (SELECT 1 FROM cfg_temporadas WHERE atual);

CREATE INDEX IF NOT EXISTS auditoria_criado_idx ON auditoria (criado_em DESC);
CREATE INDEX IF NOT EXISTS auditoria_acao_idx ON auditoria (acao text_pattern_ops);
CREATE INDEX IF NOT EXISTS auditoria_usuario_idx ON auditoria (usuario_id, criado_em DESC);

INSERT INTO pendencias_configuracao (chave, titulo, descricao, area) VALUES
  ('escopo_crac_propriedades', 'Definir o escopo da CRAC Propriedades',
   'Quais imóveis, locações e receitas ficam na CRAC Propriedades e quais ficam no clube, e se ela tem conta bancária, CNPJ e centro de custo próprios.', 'patrimonio'),
  ('planilha_atual', 'Definir o fim da planilha financeira atual',
   'Até quando a planilha do financeiro segue em paralelo, quem a atualiza e a partir de que mês o portal vira a fonte única (lançamentos e folha).', 'financeiro')
ON CONFLICT (chave) DO NOTHING;
