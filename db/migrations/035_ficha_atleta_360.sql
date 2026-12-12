-- Vincula a linha ORIGINAL da folha ao atleta, sem copiar salário nem associar por nome.
ALTER TABLE folha_itens ADD COLUMN IF NOT EXISTS atleta_id integer REFERENCES squad(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX IF NOT EXISTS folha_itens_atleta_mes_unico ON folha_itens(mes_id,atleta_id) WHERE atleta_id IS NOT NULL AND NOT fora_do_total;
CREATE INDEX IF NOT EXISTS folha_itens_atleta_idx ON folha_itens(atleta_id,mes_id) WHERE atleta_id IS NOT NULL;
-- A participação pertence ao jogo original da agenda, não à sessão GPS.
CREATE TABLE IF NOT EXISTS fut_jogo_atletas (
 jogo_id uuid NOT NULL REFERENCES fut_jogos(id),
 atleta_id integer NOT NULL REFERENCES squad(id),
 situacao text NOT NULL CHECK(situacao IN ('titular','reserva_utilizado','reserva_nao_utilizado','nao_relacionado')),
 minutos integer NOT NULL CHECK(minutos BETWEEN 0 AND 180),
 gols integer CHECK(gols BETWEEN 0 AND 50),
 assistencias integer CHECK(assistencias BETWEEN 0 AND 50),
 atualizado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
 atualizado_em timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(jogo_id,atleta_id),
 CHECK((situacao IN ('titular','reserva_utilizado') AND minutos>0) OR (situacao IN ('reserva_nao_utilizado','nao_relacionado') AND minutos=0 AND coalesce(gols,0)=0 AND coalesce(assistencias,0)=0))
);
CREATE INDEX IF NOT EXISTS fut_jogo_atletas_atleta_idx ON fut_jogo_atletas(atleta_id,jogo_id);
-- A porção individual aponta para a confirmação original de produção; estorno exclui a atribuição das consultas.
CREATE TABLE IF NOT EXISTS nut_producao_atletas (
 producao_id uuid NOT NULL REFERENCES nut_producoes(id),
 atleta_id integer NOT NULL REFERENCES squad(id),
 porcoes integer NOT NULL CHECK(porcoes BETWEEN 0 AND 10),
 atualizado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
 atualizado_em timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(producao_id,atleta_id)
);
CREATE INDEX IF NOT EXISTS nut_producao_atletas_atleta_idx ON nut_producao_atletas(atleta_id,producao_id);
