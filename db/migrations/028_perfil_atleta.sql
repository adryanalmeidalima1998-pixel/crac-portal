-- Identidade canônica do atleta: squad.id. A folha antiga exige confirmação de identidade.
ALTER TABLE folha_itens ADD COLUMN atleta_id integer REFERENCES squad(id) ON DELETE RESTRICT;
CREATE UNIQUE INDEX folha_atleta_competencia ON folha_itens(mes_id,atleta_id) WHERE atleta_id IS NOT NULL;
ALTER TABLE folha_itens ADD CHECK(atleta_id IS NULL OR grupo='Elenco');
CREATE TABLE fut_participacoes (
 jogo_id uuid NOT NULL REFERENCES fut_jogos ON DELETE CASCADE,
 atleta_id integer NOT NULL REFERENCES squad(id) ON DELETE RESTRICT,
 situacao text NOT NULL CHECK(situacao IN ('Titular','Entrou','Banco','Fora da relação')),
 minutos integer NOT NULL CHECK(minutos BETWEEN 0 AND 180),
 gols integer NOT NULL CHECK(gols BETWEEN 0 AND 99), assistencias integer NOT NULL CHECK(assistencias BETWEEN 0 AND 99),
 versao integer NOT NULL DEFAULT 1, registrado_por uuid NOT NULL REFERENCES usuarios,
 atualizado_em timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(jogo_id,atleta_id),
 CHECK(situacao IN ('Titular','Entrou') OR (minutos=0 AND gols=0 AND assistencias=0))
);
CREATE INDEX fut_participacoes_atleta ON fut_participacoes(atleta_id,jogo_id);
