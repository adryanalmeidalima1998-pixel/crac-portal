CREATE TABLE rh_fechamentos(id uuid PRIMARY KEY REFERENCES gov_processos,entidade uuid NOT NULL REFERENCES entidades,vinculo uuid NOT NULL REFERENCES rh_vinculos,competencia date NOT NULL,item uuid NOT NULL UNIQUE REFERENCES folha_itens,titulo uuid NOT NULL UNIQUE REFERENCES fin_titulos,contrato uuid NOT NULL REFERENCES jur_contratos,UNIQUE(vinculo,competencia));
CREATE FUNCTION rh_preserva_folha() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
IF EXISTS(SELECT 1 FROM rh_fechamentos WHERE item=OLD.id) THEN RAISE EXCEPTION 'Folha fechada exige ajuste versionado'; END IF;
IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW; END $$;
CREATE TRIGGER rh_item_fechado BEFORE UPDATE OR DELETE ON folha_itens FOR EACH ROW EXECUTE FUNCTION rh_preserva_folha();
CREATE TABLE rh_recibos(numero bigserial PRIMARY KEY,baixa uuid NOT NULL UNIQUE REFERENCES fin_baixas,fechamento uuid NOT NULL REFERENCES rh_fechamentos,autor uuid NOT NULL REFERENCES usuarios,criado timestamptz DEFAULT now());
