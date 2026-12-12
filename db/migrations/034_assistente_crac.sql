CREATE TABLE IF NOT EXISTS ia_limites (
 usuario_id uuid PRIMARY KEY REFERENCES usuarios(id) ON DELETE CASCADE,
 janela timestamptz NOT NULL,
 chamadas integer NOT NULL CHECK(chamadas>0)
);
CREATE TABLE IF NOT EXISTS ia_eventos (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 usuario_id uuid REFERENCES usuarios(id) ON DELETE SET NULL,
 perfil text NOT NULL,
 modelo text NOT NULL CHECK(length(modelo)<=50),
 intencao text CHECK(length(intencao)<=60),
 resultado text NOT NULL CHECK(resultado IN ('reconhecido','ambiguo','desconhecido','bloqueado','erro')),
 duracao_ms integer NOT NULL CHECK(duracao_ms>=0),
 criado_em timestamptz NOT NULL DEFAULT now(),
 feedback text CHECK(feedback IN ('util','nao_util')),
 avaliacao text CHECK(avaliacao IN ('correta','incorreta')),
 intencao_corrigida text CHECK(length(intencao_corrigida)<=60),
 revisado_por uuid REFERENCES usuarios(id),
 revisado_em timestamptz
);
CREATE INDEX IF NOT EXISTS ia_eventos_data ON ia_eventos(criado_em DESC);
CREATE TABLE IF NOT EXISTS ia_exemplos (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 texto text NOT NULL CHECK(length(texto) BETWEEN 3 AND 180),
 intencao text NOT NULL CHECK(length(intencao)<=60),
 estado text NOT NULL DEFAULT 'pendente' CHECK(estado IN ('pendente','aprovado','rejeitado')),
 criado_por uuid NOT NULL REFERENCES usuarios(id),
 criado_em timestamptz NOT NULL DEFAULT now(),
 revisado_por uuid REFERENCES usuarios(id),
 revisado_em timestamptz
);
CREATE TABLE IF NOT EXISTS ia_config (
 chave text PRIMARY KEY CHECK(chave='modelo'),
 versao text NOT NULL CHECK(length(versao)<=50),
 atualizado_por uuid REFERENCES usuarios(id),
 atualizado_em timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS ia_publicacoes (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 versao text NOT NULL,
 anterior text,
 usuario_id uuid REFERENCES usuarios(id),
 criado_em timestamptz NOT NULL DEFAULT now()
);
