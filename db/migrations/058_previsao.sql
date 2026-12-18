-- Previsão gerencial, em centavos. Sem FK financeira, emissão ou reserva automática.
CREATE TABLE fut_previsoes (
 entidade uuid NOT NULL REFERENCES entidades,
 temporada int NOT NULL,
 competicao text NOT NULL,
 versao int NOT NULL CHECK (versao>0),
 dados jsonb NOT NULL,
 motivo text NOT NULL,
 autor uuid REFERENCES usuarios,
 criado_em timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(entidade,temporada,competicao,versao)
);
INSERT INTO fut_previsoes(entidade,temporada,competicao,versao,dados,motivo)
SELECT id,2027,'Goiano',1,'{"referencia":150000000,"escopo":"pendente","folha":"","meses":[],"criterio":"","conferido":false,"alerta":null}',
'Presidência • 18/12/2026. Aguardando a folha de Guilherme e a definição das despesas incluídas.'
FROM entidades WHERE nome_curto='CRAC' ON CONFLICT DO NOTHING;
CREATE FUNCTION fut_proteger_previsao() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Registre uma nova versão da previsão'; END $$;
CREATE TRIGGER fut_previsao_historica BEFORE UPDATE OR DELETE ON fut_previsoes
 FOR EACH ROW EXECUTE FUNCTION fut_proteger_previsao();
