-- Etapa 10: DM com identidade única do atleta e disponibilidade para a comissão, consumo de materiais do DM
-- pelo Estoque, e Fisiologia (GPS Catapult, bem-estar/PSE e maturação) adaptada do sistema do corpo técnico
-- do Guarani, sem dados de lá. Incremental: nenhum prontuário, caso ou histórico existente é alterado além do
-- vínculo com o cadastro do atleta.

-- ---------------------------------------------------------------- perfil de fisiologia
ALTER TABLE usuarios DROP CONSTRAINT IF EXISTS usuarios_perfil_check;
ALTER TABLE usuarios ADD CONSTRAINT usuarios_perfil_check CHECK (perfil IN
  ('admin', 'presidencia', 'financeiro', 'executivo', 'saude', 'comissao', 'administrativo', 'compras', 'almoxarifado', 'juridico', 'comercial', 'nutricao', 'cozinha', 'fisiologia'));

-- ---------------------------------------------------------------- DM: identidade única do atleta
-- Os registros do DM guardavam só o nome. Passam a apontar para o cadastro (squad), que é o mesmo do Elenco
-- e do Futebol. O nome continua gravado (o histórico não muda); o vínculo é preenchido quando o nome bate
-- com um único atleta e, daqui para frente, na gravação.
ALTER TABLE dm_cases ADD COLUMN IF NOT EXISTS atleta_id integer REFERENCES squad(id) ON DELETE SET NULL;
ALTER TABLE dm_logs ADD COLUMN IF NOT EXISTS atleta_id integer REFERENCES squad(id) ON DELETE SET NULL;
ALTER TABLE dm_historico ADD COLUMN IF NOT EXISTS atleta_id integer REFERENCES squad(id) ON DELETE SET NULL;
ALTER TABLE status_recuperacao ADD COLUMN IF NOT EXISTS atleta_id integer REFERENCES squad(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS dm_cases_atleta_idx ON dm_cases (atleta_id);
CREATE INDEX IF NOT EXISTS dm_logs_atleta_idx ON dm_logs (atleta_id);
CREATE INDEX IF NOT EXISTS dm_historico_atleta_idx ON dm_historico (atleta_id);
CREATE INDEX IF NOT EXISTS status_recuperacao_atleta_idx ON status_recuperacao (atleta_id);

WITH unicos AS (SELECT lower(btrim(nome)) k, min(id) id FROM squad GROUP BY 1 HAVING count(*) = 1)
UPDATE dm_cases c SET atleta_id = u.id FROM unicos u WHERE c.atleta_id IS NULL AND lower(btrim(c.jogador)) = u.k;
WITH unicos AS (SELECT lower(btrim(nome)) k, min(id) id FROM squad GROUP BY 1 HAVING count(*) = 1)
UPDATE dm_logs c SET atleta_id = u.id FROM unicos u WHERE c.atleta_id IS NULL AND lower(btrim(c.jogador)) = u.k;
WITH unicos AS (SELECT lower(btrim(nome)) k, min(id) id FROM squad GROUP BY 1 HAVING count(*) = 1)
UPDATE dm_historico c SET atleta_id = u.id FROM unicos u WHERE c.atleta_id IS NULL AND lower(btrim(c.jogador)) = u.k;
WITH unicos AS (SELECT lower(btrim(nome)) k, min(id) id FROM squad GROUP BY 1 HAVING count(*) = 1)
UPDATE status_recuperacao c SET atleta_id = u.id FROM unicos u WHERE c.atleta_id IS NULL AND lower(btrim(c.jogador)) = u.k;

-- ---------------------------------------------------------------- disponibilidade esportiva
-- O DM pode fixar a disponibilidade do caso; sem isso, vale a regra pelo status e estágio (src/lib/saude/disponibilidade.ts).
ALTER TABLE dm_cases ADD COLUMN IF NOT EXISTS disponibilidade text
  CHECK (disponibilidade IS NULL OR disponibilidade IN ('indisponivel', 'restrito', 'disponivel'));

-- Histórico do que a comissão passou a ver: só a situação e a previsão, sem dado clínico.
CREATE TABLE IF NOT EXISTS sau_disponibilidade_historico (
  id bigserial PRIMARY KEY,
  atleta_id integer NOT NULL REFERENCES squad(id) ON DELETE CASCADE,
  situacao text NOT NULL CHECK (situacao IN ('indisponivel', 'restrito', 'disponivel')),
  previsao_retorno date,
  origem text NOT NULL CHECK (origem IN ('caso', 'alta', 'exclusao')),
  registrado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  registrado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sau_disp_hist_atleta_idx ON sau_disponibilidade_historico (atleta_id, registrado_em DESC);

-- ---------------------------------------------------------------- materiais do DM pelo Estoque
CREATE TABLE IF NOT EXISTS dm_parametros (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  local_id uuid REFERENCES est_locais(id),
  atualizado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
INSERT INTO dm_parametros (id) VALUES (true) ON CONFLICT DO NOTHING;
-- Local padrão: o "Departamento médico" que o Estoque já cria (migration 010), se existir.
UPDATE dm_parametros SET local_id = (SELECT id FROM est_locais WHERE nome = 'Departamento médico' AND ativo LIMIT 1) WHERE id AND local_id IS NULL;

-- O consumo fica do lado do DM (pode apontar o caso); a movimentação de estoque leva só item, quantidade,
-- local e "Departamento médico" com o número do consumo, sem atleta nem diagnóstico.
CREATE TABLE IF NOT EXISTS dm_consumos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  numero text NOT NULL UNIQUE,
  data date NOT NULL,
  local_id uuid NOT NULL REFERENCES est_locais(id),
  caso_id integer REFERENCES dm_cases(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'rascunho' CHECK (status IN ('rascunho', 'confirmado', 'cancelado')),
  observacao text CHECK (observacao IS NULL OR length(observacao) <= 500),
  chave_envio uuid NOT NULL UNIQUE,
  criado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  confirmado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  confirmado_em timestamptz,
  motivo_cancelamento text CHECK (motivo_cancelamento IS NULL OR length(motivo_cancelamento) <= 500)
);
CREATE TABLE IF NOT EXISTS dm_consumo_itens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  consumo_id uuid NOT NULL REFERENCES dm_consumos(id) ON DELETE CASCADE,
  item_id uuid NOT NULL REFERENCES est_itens(id),
  quantidade numeric(14,3) NOT NULL CHECK (quantidade > 0),
  UNIQUE (consumo_id, item_id)
);

-- ---------------------------------------------------------------- Fisiologia
-- Importação em duas etapas: a prévia guarda o arquivo e mostra os nomes sem correspondência; a confirmação
-- cria a sessão. O mesmo arquivo (mesmo conteúdo) não entra duas vezes.
CREATE TABLE IF NOT EXISTS fis_importacoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tipo text NOT NULL CHECK (tipo IN ('gps', 'bem_estar')),
  arquivo_nome text CHECK (arquivo_nome IS NULL OR length(arquivo_nome) <= 200),
  arquivo_hash text NOT NULL CHECK (length(arquivo_hash) = 64),
  conteudo text NOT NULL CHECK (length(conteudo) <= 5000000),
  parametros jsonb NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'previa' CHECK (status IN ('previa', 'confirmada', 'descartada')),
  resultado jsonb,
  criado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  confirmado_em timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS fis_importacoes_hash_ok ON fis_importacoes (tipo, arquivo_hash) WHERE status = 'confirmada';

CREATE TABLE IF NOT EXISTS fis_sessoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  equipe_id uuid NOT NULL REFERENCES fut_equipes(id),
  data date NOT NULL,
  tipo text NOT NULL DEFAULT 'Treino' CHECK (tipo IN ('Treino', 'Jogo', 'Goleiros', 'Recuperação')),
  periodo text NOT NULL DEFAULT 'Manhã' CHECK (periodo IN ('Manhã', 'Tarde', 'Noite')),
  titulo text NOT NULL CHECK (length(titulo) BETWEEN 2 AND 160),
  fut_sessao_id uuid REFERENCES fut_sessoes(id) ON DELETE SET NULL,
  fut_jogo_id uuid REFERENCES fut_jogos(id) ON DELETE SET NULL,
  goleiros boolean NOT NULL DEFAULT false,
  formato text NOT NULL CHECK (formato IN ('EN', 'PT')),
  blocos text[] NOT NULL DEFAULT '{}',
  arquivo_hash text NOT NULL UNIQUE,
  importacao_id uuid REFERENCES fis_importacoes(id) ON DELETE SET NULL,
  criado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS fis_sessoes_equipe_data_idx ON fis_sessoes (equipe_id, data DESC);

-- Uma linha por atleta e bloco da sessão ('' = sessão inteira, que é a que entra no acumulado).
-- Métricas e unidades do Catapult como no Guarani: distâncias em metros, velocidade em km/h.
CREATE TABLE IF NOT EXISTS fis_gps (
  id bigserial PRIMARY KEY,
  sessao_id uuid NOT NULL REFERENCES fis_sessoes(id) ON DELETE CASCADE,
  atleta_id integer NOT NULL REFERENCES squad(id),
  nome_origem text NOT NULL,
  posicao_origem text,
  bloco text NOT NULL DEFAULT '',
  distancia numeric(10,1) NOT NULL DEFAULT 0,
  hsr numeric(10,1) NOT NULL DEFAULT 0,
  sprint numeric(10,1) NOT NULL DEFAULT 0,
  n_sprints integer NOT NULL DEFAULT 0,
  aceleracoes integer NOT NULL DEFAULT 0,
  desaceleracoes integer NOT NULL DEFAULT 0,
  vel_max numeric(5,2) NOT NULL DEFAULT 0,
  duracao_min numeric(6,1),
  extras jsonb,
  UNIQUE (sessao_id, atleta_id, bloco)
);
CREATE INDEX IF NOT EXISTS fis_gps_atleta_idx ON fis_gps (atleta_id);

-- Nomes de fontes externas (Catapult, formulários) já ligados a um atleta: a próxima importação reconhece sozinha.
CREATE TABLE IF NOT EXISTS fis_aliases (
  nome_norm text PRIMARY KEY CHECK (length(nome_norm) BETWEEN 1 AND 160),
  atleta_id integer NOT NULL REFERENCES squad(id) ON DELETE CASCADE,
  fonte text NOT NULL CHECK (fonte IN ('gps', 'bem_estar')),
  criado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now()
);

-- Bem-estar (pré-treino) e PSE (pós-treino): mesmas perguntas do formulário do Guarani.
CREATE TABLE IF NOT EXISTS fis_bem_estar (
  id bigserial PRIMARY KEY,
  atleta_id integer NOT NULL REFERENCES squad(id) ON DELETE CASCADE,
  data date NOT NULL,
  momento text NOT NULL CHECK (momento IN ('pre', 'pos')),
  sono numeric(4,1) CHECK (sono BETWEEN 0 AND 10),
  horas_sono numeric(4,1) CHECK (horas_sono BETWEEN 0 AND 24),
  recuperacao numeric(4,1) CHECK (recuperacao BETWEEN 0 AND 10),
  urina smallint CHECK (urina BETWEEN 1 AND 8),
  dor numeric(4,1) CHECK (dor BETWEEN 0 AND 10),
  dor_local text CHECK (dor_local IS NULL OR length(dor_local) <= 120),
  gastro text CHECK (gastro IS NULL OR length(gastro) <= 200),
  peso numeric(5,1) CHECK (peso BETWEEN 30 AND 200),
  pse numeric(4,1) CHECK (pse BETWEEN 0 AND 10),
  duracao_min integer CHECK (duracao_min BETWEEN 1 AND 400),
  origem text NOT NULL DEFAULT 'portal' CHECK (origem IN ('portal', 'planilha')),
  importacao_id uuid REFERENCES fis_importacoes(id) ON DELETE SET NULL,
  registrado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  registrado_em timestamptz NOT NULL DEFAULT now(),
  UNIQUE (atleta_id, data, momento)
);
CREATE INDEX IF NOT EXISTS fis_bem_estar_data_idx ON fis_bem_estar (data DESC);

-- Maturação somática (Mirwald 2002), como no Guarani, para as categorias de base.
CREATE TABLE IF NOT EXISTS fis_maturacao (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  atleta_id integer NOT NULL REFERENCES squad(id) ON DELETE CASCADE,
  data date NOT NULL,
  sexo text NOT NULL DEFAULT 'Masculino' CHECK (sexo IN ('Masculino', 'Feminino')),
  estatura numeric(5,1) NOT NULL CHECK (estatura BETWEEN 100 AND 230),
  peso numeric(5,1) NOT NULL CHECK (peso BETWEEN 20 AND 150),
  banco numeric(5,1) NOT NULL DEFAULT 40 CHECK (banco BETWEEN 0 AND 80),
  sentado_chao numeric(5,1) NOT NULL CHECK (sentado_chao BETWEEN 60 AND 200),
  altura_sentado numeric(5,1) NOT NULL,
  comprimento_pernas numeric(5,1) NOT NULL,
  idade_decimal numeric(6,2) NOT NULL,
  offset_pvc numeric(6,2) NOT NULL,
  idade_pvc numeric(6,2) NOT NULL,
  estado text NOT NULL,
  timing text NOT NULL,
  observacoes text CHECK (observacoes IS NULL OR length(observacoes) <= 1000),
  responsavel text CHECK (responsavel IS NULL OR length(responsavel) <= 120),
  chave_envio uuid NOT NULL UNIQUE,
  criado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS fis_maturacao_atleta_idx ON fis_maturacao (atleta_id, data DESC);

CREATE TABLE IF NOT EXISTS fis_historico (
  id bigserial PRIMARY KEY,
  alvo_tipo text NOT NULL,
  alvo_id text NOT NULL,
  acao text NOT NULL,
  detalhes jsonb NOT NULL DEFAULT '{}',
  usuario_id uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS fis_historico_alvo_idx ON fis_historico (alvo_tipo, alvo_id);

INSERT INTO pendencias_configuracao (chave, titulo, descricao, area)
SELECT 'local_dm', 'Informar o local de estoque do departamento médico',
  'O consumo de materiais do DM baixa o estoque desse local. Cadastre-o em Estoque (se ainda não existir) e escolha em Saúde e Performance > Materiais do DM.', 'configuracoes'
WHERE (SELECT local_id FROM dm_parametros WHERE id) IS NULL
ON CONFLICT (chave) DO NOTHING;
