-- Etapa 9 do ERP: Futebol e comissão técnica a partir do Elenco (tabela squad) existente.
-- Equipes (Profissional e Base), vínculo do atleta com equipe e temporada (com histórico: o mesmo cadastro
-- passa da Base ao Profissional), comissão técnica por equipe, contratos do Jurídico ligados ao atleta e a
-- programação esportiva (sessões com exercícios, jogos e biblioteca). A agenda lê as próprias sessões e jogos:
-- não há registro duplicado. Incremental e idempotente.

-- ---------------------------------------------------------------- equipes
CREATE TABLE IF NOT EXISTS fut_equipes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entidade_id uuid NOT NULL REFERENCES entidades(id),
  codigo text NOT NULL UNIQUE CHECK (codigo ~ '^[A-Z0-9-]{2,20}$'),
  nome text NOT NULL CHECK (length(nome) BETWEEN 2 AND 80),
  tipo text NOT NULL CHECK (tipo IN ('profissional', 'base')),
  idade_maxima integer CHECK (idade_maxima IS NULL OR idade_maxima BETWEEN 8 AND 23),
  ordem integer NOT NULL DEFAULT 0,
  ativa boolean NOT NULL DEFAULT true,
  criado_em timestamptz NOT NULL DEFAULT now()
);
INSERT INTO fut_equipes (entidade_id, codigo, nome, tipo, idade_maxima, ordem)
SELECT e.id, x.codigo, x.nome, x.tipo, x.idade, x.ordem
FROM entidades e CROSS JOIN (VALUES ('PRO', 'Profissional', 'profissional', NULL::int, 1), ('SUB20', 'Sub-20', 'base', 20, 2),
  ('SUB17', 'Sub-17', 'base', 17, 3), ('SUB15', 'Sub-15', 'base', 15, 4)) x(codigo, nome, tipo, idade, ordem)
WHERE e.nome_curto = 'CRAC'
ON CONFLICT (codigo) DO NOTHING;

-- ---------------------------------------------------------------- vínculo do atleta (histórico)
-- Um vínculo aberto por atleta (fim nulo). Promover = fechar o atual e abrir outro, no mesmo cadastro (squad).
CREATE TABLE IF NOT EXISTS fut_vinculos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  atleta_id integer NOT NULL REFERENCES squad(id) ON DELETE CASCADE,
  equipe_id uuid NOT NULL REFERENCES fut_equipes(id),
  temporada integer NOT NULL CHECK (temporada BETWEEN 2000 AND 2100),
  inicio date NOT NULL,
  fim date,
  motivo text NOT NULL CHECK (motivo IN ('cadastro', 'promocao', 'retorno', 'emprestimo', 'transferencia_interna', 'desligamento')),
  observacao text CHECK (observacao IS NULL OR length(observacao) <= 500),
  chave uuid UNIQUE,
  criado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  CHECK (fim IS NULL OR fim >= inicio)
);
CREATE UNIQUE INDEX IF NOT EXISTS fut_vinculos_um_aberto ON fut_vinculos (atleta_id) WHERE fim IS NULL;
CREATE INDEX IF NOT EXISTS fut_vinculos_equipe_idx ON fut_vinculos (equipe_id) WHERE fim IS NULL;

-- Atletas já cadastrados entram no Profissional da temporada 2027 (a do Elenco do portal), sem novo cadastro.
INSERT INTO fut_vinculos (atleta_id, equipe_id, temporada, inicio, motivo, observacao)
SELECT s.id, (SELECT id FROM fut_equipes WHERE codigo = 'PRO'), 2027, COALESCE(s.contrato_inicio, (now() AT TIME ZONE 'America/Sao_Paulo')::date), 'cadastro', 'Vínculo inicial (Etapa 9)'
FROM squad s
WHERE EXISTS (SELECT 1 FROM fut_equipes WHERE codigo = 'PRO') AND NOT EXISTS (SELECT 1 FROM fut_vinculos v WHERE v.atleta_id = s.id);

-- Atleta no cadastro de parceiros (para ser parte de contrato no Jurídico).
ALTER TABLE squad ADD COLUMN IF NOT EXISTS parceiro_id uuid REFERENCES parceiros(id);

-- ---------------------------------------------------------------- comissão técnica por equipe
CREATE TABLE IF NOT EXISTS fut_comissao (
  usuario_id uuid NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  equipe_id uuid NOT NULL REFERENCES fut_equipes(id) ON DELETE CASCADE,
  funcao text NOT NULL CHECK (funcao IN ('treinador', 'auxiliar', 'preparador', 'goleiros', 'analista', 'coordenador')),
  criado_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (usuario_id, equipe_id)
);

-- ---------------------------------------------------------------- contratos do atleta (registro de origem)
CREATE TABLE IF NOT EXISTS fut_contratos_atleta (
  contrato_id uuid PRIMARY KEY REFERENCES jur_contratos(id),
  atleta_id integer NOT NULL REFERENCES squad(id) ON DELETE CASCADE,
  criado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS fut_contratos_atleta_idx ON fut_contratos_atleta (atleta_id);

-- ---------------------------------------------------------------- programação esportiva
-- Biblioteca de exercícios (da equipe ou de todas, quando equipe_id é nulo).
CREATE TABLE IF NOT EXISTS fut_exercicios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  equipe_id uuid REFERENCES fut_equipes(id),
  tipo text NOT NULL DEFAULT 'campo' CHECK (tipo IN ('campo', 'goleiros')),
  titulo text NOT NULL CHECK (length(titulo) BETWEEN 2 AND 160),
  categoria text CHECK (categoria IS NULL OR length(categoria) <= 60),
  fase text CHECK (fase IS NULL OR length(fase) <= 60),
  minutos integer CHECK (minutos IS NULL OR minutos BETWEEN 0 AND 600),
  espaco text CHECK (espaco IS NULL OR length(espaco) <= 80),
  jogadores integer CHECK (jogadores IS NULL OR jogadores BETWEEN 0 AND 60),
  series integer CHECK (series IS NULL OR series BETWEEN 0 AND 60),
  objetivo text CHECK (objetivo IS NULL OR length(objetivo) <= 1000),
  descricao text CHECK (descricao IS NULL OR length(descricao) <= 2000),
  regras text CHECK (regras IS NULL OR length(regras) <= 2000),
  favorito boolean NOT NULL DEFAULT false,
  arquivado boolean NOT NULL DEFAULT false,
  criado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);

-- Sessão de treino: é o próprio registro da agenda (a agenda lê esta tabela e a de jogos).
CREATE TABLE IF NOT EXISTS fut_sessoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  equipe_id uuid NOT NULL REFERENCES fut_equipes(id),
  data date NOT NULL,
  horario time,
  tipo text NOT NULL DEFAULT 'campo' CHECK (tipo IN ('campo', 'goleiros')),
  valencia text CHECK (valencia IS NULL OR length(valencia) <= 40),
  objetivo text CHECK (objetivo IS NULL OR length(objetivo) <= 500),
  local text CHECK (local IS NULL OR length(local) <= 120),
  status text NOT NULL DEFAULT 'planejada' CHECK (status IN ('planejada', 'realizada', 'cancelada')),
  responsavel text CHECK (responsavel IS NULL OR length(responsavel) <= 120),
  material text CHECK (material IS NULL OR length(material) <= 1000),
  observacoes text CHECK (observacoes IS NULL OR length(observacoes) <= 2000),
  chave_envio uuid NOT NULL UNIQUE,
  criado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS fut_sessoes_equipe_data_idx ON fut_sessoes (equipe_id, data);

CREATE TABLE IF NOT EXISTS fut_sessao_blocos (
  sessao_id uuid NOT NULL REFERENCES fut_sessoes(id) ON DELETE CASCADE,
  posicao integer NOT NULL CHECK (posicao BETWEEN 0 AND 60),
  exercicio_id uuid REFERENCES fut_exercicios(id) ON DELETE SET NULL,
  titulo text NOT NULL CHECK (length(titulo) BETWEEN 2 AND 160),
  categoria text CHECK (categoria IS NULL OR length(categoria) <= 60),
  fase text CHECK (fase IS NULL OR length(fase) <= 60),
  minutos integer CHECK (minutos IS NULL OR minutos BETWEEN 0 AND 600),
  espaco text CHECK (espaco IS NULL OR length(espaco) <= 80),
  grupo text CHECK (grupo IS NULL OR length(grupo) <= 80),
  descricao text CHECK (descricao IS NULL OR length(descricao) <= 2000),
  realizado integer CHECK (realizado IS NULL OR realizado BETWEEN 0 AND 600),
  PRIMARY KEY (sessao_id, posicao)
);

CREATE TABLE IF NOT EXISTS fut_jogos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  equipe_id uuid NOT NULL REFERENCES fut_equipes(id),
  data date NOT NULL,
  horario time,
  adversario text NOT NULL CHECK (length(adversario) BETWEEN 2 AND 120),
  mando text NOT NULL DEFAULT 'casa' CHECK (mando IN ('casa', 'fora', 'neutro')),
  competicao text CHECK (competicao IS NULL OR length(competicao) <= 80),
  local text CHECK (local IS NULL OR length(local) <= 120),
  gols_pro integer CHECK (gols_pro IS NULL OR gols_pro BETWEEN 0 AND 50),
  gols_contra integer CHECK (gols_contra IS NULL OR gols_contra BETWEEN 0 AND 50),
  status text NOT NULL DEFAULT 'agendado' CHECK (status IN ('agendado', 'realizado', 'adiado', 'cancelado')),
  chave_envio uuid NOT NULL UNIQUE,
  criado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  CHECK ((gols_pro IS NULL) = (gols_contra IS NULL))
);
CREATE INDEX IF NOT EXISTS fut_jogos_equipe_data_idx ON fut_jogos (equipe_id, data);

CREATE TABLE IF NOT EXISTS fut_historico (
  id bigserial PRIMARY KEY,
  alvo_tipo text NOT NULL CHECK (alvo_tipo IN ('atleta', 'equipe', 'sessao', 'jogo', 'exercicio')),
  alvo_id text NOT NULL,
  acao text NOT NULL,
  detalhes jsonb NOT NULL DEFAULT '{}',
  usuario_id uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS fut_historico_alvo_idx ON fut_historico (alvo_tipo, alvo_id, id);
