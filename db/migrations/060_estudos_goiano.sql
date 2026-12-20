-- Hipóteses privadas de trabalho vinculadas à versão do Goiano. Não são lançamentos.
CREATE TABLE fut_estudos_goiano (
 entidade uuid NOT NULL, temporada int NOT NULL DEFAULT 2027 CHECK(temporada=2027),
 competicao text NOT NULL DEFAULT 'Goiano' CHECK(competicao='Goiano'),
 plano int NOT NULL, versao int NOT NULL CHECK(versao>0),
 dados jsonb NOT NULL, autor uuid NOT NULL REFERENCES usuarios(id),
 criado_em timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(entidade,temporada,competicao,versao),
 FOREIGN KEY(entidade,temporada,competicao,plano) REFERENCES fut_previsoes(entidade,temporada,competicao,versao)
);
CREATE TRIGGER estudo_goiano_historico BEFORE UPDATE OR DELETE ON fut_estudos_goiano FOR EACH ROW EXECUTE FUNCTION fut_proteger_previsao();
