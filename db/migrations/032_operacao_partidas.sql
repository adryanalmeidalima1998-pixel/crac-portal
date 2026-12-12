-- Operação da partida: agenda existente é a fonte única de jogos, sem criar calendário paralelo.
CREATE TABLE IF NOT EXISTS op_jogos (
  jogo_id uuid PRIMARY KEY REFERENCES fut_jogos(id) ON DELETE CASCADE,
  aberto_por uuid REFERENCES usuarios(id),
  aberto_em timestamptz NOT NULL DEFAULT now(),
  orcamento_estimado numeric(14,2) CHECK (orcamento_estimado >= 0),
  justificativa_orcamento text CHECK (length(justificativa_orcamento)<=1000)
);
CREATE TABLE IF NOT EXISTS op_jogo_tarefas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  jogo_id uuid NOT NULL REFERENCES op_jogos(jogo_id) ON DELETE CASCADE,
  chave text NOT NULL,
  departamento text NOT NULL,
  titulo text NOT NULL,
  offset_horas integer NOT NULL,
  somente_casa boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente','em_andamento','concluido','bloqueado','dispensado')),
  responsavel_id uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  observacao text CHECK (length(observacao)<=2000),
  evidencia text CHECK (length(evidencia)<=1000),
  atualizado_por uuid REFERENCES usuarios(id),
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  concluido_em timestamptz,
  UNIQUE (jogo_id,chave)
);
CREATE INDEX IF NOT EXISTS op_jogo_tarefas_jogo_idx ON op_jogo_tarefas(jogo_id,departamento);
-- Vínculos com os documentos originais. Não geram lançamentos nem duplicam valores.
CREATE TABLE IF NOT EXISTS op_jogo_documentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  jogo_id uuid NOT NULL REFERENCES op_jogos(jogo_id) ON DELETE CASCADE,
  requisicao_id uuid REFERENCES cmp_requisicoes(id) ON DELETE CASCADE,
  pedido_id uuid REFERENCES cmp_pedidos(id) ON DELETE CASCADE,
  titulo_id uuid REFERENCES fin_titulos(id) ON DELETE CASCADE,
  criado_por uuid REFERENCES usuarios(id),
  criado_em timestamptz NOT NULL DEFAULT now(),
  CHECK (num_nonnulls(requisicao_id,pedido_id,titulo_id)=1),
  UNIQUE (requisicao_id), UNIQUE (pedido_id), UNIQUE (titulo_id)
);
