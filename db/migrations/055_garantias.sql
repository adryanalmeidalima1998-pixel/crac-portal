CREATE OR REPLACE FUNCTION gov_preservar() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' OR (NEW.versao<>OLD.versao+1 AND NOT (NEW.versao=1 AND OLD.versao=1 AND NOT EXISTS(SELECT 1 FROM gov_eventos WHERE alvo=OLD.id))) OR NEW.id<>OLD.id OR NEW.entidade<>OLD.entidade OR NEW.autor<>OLD.autor OR NEW.tipo<>OLD.tipo OR NEW.guardar_ate<OLD.guardar_ate THEN RAISE EXCEPTION 'Processo deve manter histórico e avançar uma versão';END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER gov_versao BEFORE UPDATE OR DELETE ON gov_processos FOR EACH ROW WHEN (OLD.versao IS NOT NULL) EXECUTE FUNCTION gov_preservar();
CREATE TRIGGER gov_mandato_fixo BEFORE DELETE ON gov_designacoes FOR EACH ROW EXECUTE FUNCTION fin_linhas_imutaveis();
CREATE TRIGGER gov_assinatura_fixa BEFORE UPDATE OR DELETE ON jur_retorno FOR EACH ROW EXECUTE FUNCTION fin_linhas_imutaveis();
CREATE TRIGGER gov_decisao_fixa BEFORE UPDATE OR DELETE ON com_versoes FOR EACH ROW EXECUTE FUNCTION fin_linhas_imutaveis();
CREATE TRIGGER gov_comprovacao_fixa BEFORE UPDATE OR DELETE ON rh_recibos FOR EACH ROW EXECUTE FUNCTION fin_linhas_imutaveis();
CREATE INDEX gov_fila ON gov_processos(entidade,autor,atualizado DESC);
CREATE INDEX gov_acessos ON gov_eventos(autor,alvo,area);
