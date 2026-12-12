-- RH conserva o cadastro único de pessoas (parceiros), vínculos e lotações históricos.
CREATE TABLE IF NOT EXISTS rh_colaboradores (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entidade_id uuid NOT NULL REFERENCES entidades(id),
  parceiro_id uuid NOT NULL REFERENCES parceiros(id),
  matricula text CHECK (length(matricula)<=40),
  criado_por uuid REFERENCES usuarios(id),
  criado_em timestamptz NOT NULL DEFAULT now(),
  UNIQUE(entidade_id,parceiro_id),
  UNIQUE(entidade_id,matricula)
);
CREATE TABLE IF NOT EXISTS rh_vinculos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  colaborador_id uuid NOT NULL REFERENCES rh_colaboradores(id),
  tipo text NOT NULL CHECK (tipo IN ('clt','pj','estagio','autonomo','outro')),
  funcao text NOT NULL CHECK(length(funcao) BETWEEN 2 AND 120),
  centro_custo_id uuid NOT NULL REFERENCES centros_custo(id),
  inicio date NOT NULL,
  fim date CHECK (fim>inicio),
  contrato_id uuid REFERENCES jur_contratos(id),
  observacao text CHECK(length(observacao)<=1000),
  criado_por uuid REFERENCES usuarios(id),
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS rh_vinculos_colaborador_idx ON rh_vinculos(colaborador_id,inicio);
CREATE TABLE IF NOT EXISTS rh_documentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  colaborador_id uuid NOT NULL REFERENCES rh_colaboradores(id),
  tipo text NOT NULL CHECK (length(tipo) BETWEEN 2 AND 100),
  emissao date,
  vencimento date,
  arquivo_nome text,
  arquivo_mime text,
  arquivo bytea CHECK (octet_length(arquivo)<=4194304),
  substituido_por uuid REFERENCES rh_documentos(id),
  criado_por uuid REFERENCES usuarios(id),
  criado_em timestamptz NOT NULL DEFAULT now(),
  CHECK (vencimento IS NULL OR emissao IS NULL OR vencimento>=emissao)
);
CREATE TABLE IF NOT EXISTS rh_escalas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  colaborador_id uuid NOT NULL REFERENCES rh_colaboradores(id),
  local_id uuid NOT NULL REFERENCES pat_imoveis(id),
  inicio timestamp NOT NULL,
  fim timestamp NOT NULL CHECK(fim>inicio),
  situacao text NOT NULL DEFAULT 'planejada' CHECK(situacao IN ('planejada','realizada','cancelada')),
  observacao text CHECK(length(observacao)<=500),
  criado_por uuid REFERENCES usuarios(id),
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS rh_escalas_colab_idx ON rh_escalas(colaborador_id,inicio);
CREATE TABLE IF NOT EXISTS rh_quartos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  imovel_id uuid NOT NULL REFERENCES pat_imoveis(id),
  nome text NOT NULL CHECK(length(nome) BETWEEN 1 AND 80),
  capacidade int NOT NULL CHECK(capacidade BETWEEN 1 AND 100),
  ativo boolean NOT NULL DEFAULT true,
  criado_por uuid REFERENCES usuarios(id),
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS rh_quartos_imovel_nome ON rh_quartos(imovel_id,lower(nome));
-- Saída é data exclusiva: transferência no mesmo dia não duplica ocupantes.
CREATE TABLE IF NOT EXISTS rh_ocupacoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  quarto_id uuid NOT NULL REFERENCES rh_quartos(id),
  atleta_id integer REFERENCES squad(id),
  colaborador_id uuid REFERENCES rh_colaboradores(id),
  inicio date NOT NULL,
  fim date CHECK(fim>inicio),
  motivo_saida text CHECK(length(motivo_saida)<=500),
  criado_por uuid REFERENCES usuarios(id),
  criado_em timestamptz NOT NULL DEFAULT now(),
  CHECK(num_nonnulls(atleta_id,colaborador_id)=1)
);
CREATE INDEX IF NOT EXISTS rh_ocupacoes_quarto_idx ON rh_ocupacoes(quarto_id,inicio,fim);
-- Calendário editorial. Não duplica jogos ou obrigações de patrocínio.
CREATE TABLE IF NOT EXISTS com_conteudos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entidade_id uuid NOT NULL REFERENCES entidades(id),
  temporada int NOT NULL REFERENCES cfg_temporadas(ano),
  titulo text NOT NULL CHECK(length(titulo) BETWEEN 3 AND 180),
  pauta text NOT NULL CHECK(length(pauta) BETWEEN 3 AND 3000),
  canal text NOT NULL CHECK(canal IN ('instagram','facebook','youtube','site','whatsapp','imprensa','crac_tv','outro')),
  previsto timestamp NOT NULL,
  responsavel_id uuid REFERENCES usuarios(id),
  jogo_id uuid REFERENCES fut_jogos(id),
  contrapartida_id uuid REFERENCES com_contrapartidas(id),
  status text NOT NULL DEFAULT 'pauta' CHECK(status IN ('pauta','producao','revisao','aprovado','programado','publicado','cancelado')),
  observacao text CHECK(length(observacao)<=1500),
  publicado_em timestamp,
  evidencia text CHECK(length(evidencia)<=500),
  aprovado_por uuid REFERENCES usuarios(id),
  aprovado_em timestamptz,
  criado_por uuid REFERENCES usuarios(id),
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS com_conteudos_calendario_idx ON com_conteudos(entidade_id,temporada,previsto);
CREATE TABLE IF NOT EXISTS com_conteudo_anexos (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 conteudo_id uuid NOT NULL REFERENCES com_conteudos(id) ON DELETE CASCADE,
 nome text NOT NULL,
 mime text NOT NULL,
 arquivo bytea NOT NULL CHECK(octet_length(arquivo)<=4194304),
 criado_por uuid REFERENCES usuarios(id),
 criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS rh_parametros (
 entidade_id uuid PRIMARY KEY REFERENCES entidades(id),
 dias_alerta int NOT NULL DEFAULT 30 CHECK(dias_alerta BETWEEN 1 AND 365),
 atualizado_por uuid REFERENCES usuarios(id),
 atualizado_em timestamptz NOT NULL DEFAULT now()
);
