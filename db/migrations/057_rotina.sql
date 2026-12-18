CREATE TABLE gov_rotinas (entidade uuid NOT NULL REFERENCES entidades,dia date NOT NULL,rotina text NOT NULL,executada timestamptz NOT NULL DEFAULT now(),pendentes int NOT NULL,PRIMARY KEY(entidade,dia,rotina));
CREATE TABLE gov_tarefas (processo uuid NOT NULL REFERENCES gov_processos,versao int NOT NULL,dia date NOT NULL,usuario uuid NOT NULL REFERENCES usuarios,criado timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(processo,versao));
CREATE FUNCTION gov_verificar_certidoes(e uuid) RETURNS int LANGUAGE plpgsql AS $$
DECLARE hoje date:=(now() AT TIME ZONE 'America/Sao_Paulo')::date; total int;
BEGIN
PERFORM pg_advisory_xact_lock(hashtextextended(e::text||'certidoes',0));
INSERT INTO gov_tarefas(processo,versao,dia,usuario)
SELECT id,versao,hoje,(dados->>'responsavel')::uuid FROM gov_processos WHERE tipo='regularidade' AND entidade=e AND
(estado IN('pendente','indisponível') OR dados->>'resposta' IN('irregular','pendente') OR (dados->>'validade')::date<=hoje+7 OR (dados->>'proxima')::date<=hoje)
ON CONFLICT DO NOTHING;
SELECT count(*) INTO total FROM gov_tarefas t JOIN gov_processos g ON g.id=t.processo AND g.versao=t.versao WHERE g.entidade=e;
INSERT INTO gov_rotinas(entidade,dia,rotina,pendentes) VALUES(e,hoje,'certidoes',total) ON CONFLICT(entidade,dia,rotina) DO UPDATE SET executada=now(),pendentes=excluded.pendentes;
RETURN total;
END $$;
