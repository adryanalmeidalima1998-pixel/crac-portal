-- Um parecer de sanções só vale no âmbito em que foi analisado.
ALTER TABLE forn_conferencias ADD COLUMN regra_id bigint REFERENCES forn_regras(id);
CREATE INDEX forn_revisoes_regra ON forn_conferencias(protocolo_id,regra_id,id DESC) WHERE item='sancoes';
-- Impedir edição da conta mestre de fornecedor sem novo ato de titularidade.
CREATE FUNCTION forn_preservar_identidade() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF (NEW.documento IS DISTINCT FROM OLD.documento OR NOT ('fornecedor'=ANY(NEW.papeis)))
 AND EXISTS(SELECT 1 FROM forn_protocolos WHERE parceiro_id=OLD.id) THEN
 RAISE EXCEPTION 'Parceiro vinculado a protocolo. Preserve documento e papel de fornecedor.'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER forn_identidade BEFORE UPDATE OF documento,papeis ON parceiros FOR EACH ROW EXECUTE FUNCTION forn_preservar_identidade();
