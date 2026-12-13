-- Atividades operacionais compartilhadas do Profissional; sessões e partidas
-- permanecem nas tabelas originais. Nenhum dado de demonstração.
CREATE TABLE IF NOT EXISTS fut_programacao_itens (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 equipe_id uuid NOT NULL REFERENCES fut_equipes(id),
 data date NOT NULL,
 periodo text NOT NULL CHECK (periodo IN ('manha','tarde','noite')),
 horario time,
 horario_texto text CHECK (length(horario_texto)<=40),
 tipo text NOT NULL CHECK (tipo IN ('apresentacao','refeicao','reuniao','preparacao','recuperacao','folga','viagem','outro')),
 titulo text NOT NULL CHECK (length(titulo) BETWEEN 2 AND 90),
 local text CHECK (length(local)<=100),
 observacao text CHECK (length(observacao)<=180),
 chave_envio uuid NOT NULL,
 versao integer NOT NULL DEFAULT 1 CHECK (versao>0),
 cancelado_em timestamptz,
 criado_por uuid REFERENCES usuarios(id),
 criado_em timestamptz NOT NULL DEFAULT now(),
 atualizado_em timestamptz NOT NULL DEFAULT now(),
 UNIQUE (chave_envio,data)
);
CREATE INDEX IF NOT EXISTS fut_programacao_semana_idx ON fut_programacao_itens(equipe_id,data) WHERE cancelado_em IS NULL;
