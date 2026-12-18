CREATE TABLE rh_admissoes(id uuid PRIMARY KEY REFERENCES gov_processos,vinculo uuid NOT NULL UNIQUE REFERENCES rh_vinculos,usuario uuid REFERENCES usuarios,atleta int REFERENCES squad,formalizada timestamptz,encerrada timestamptz);
CREATE TABLE rh_devolucoes(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),vinculo uuid NOT NULL UNIQUE REFERENCES rh_vinculos,criado timestamptz DEFAULT now(),concluida timestamptz,prova uuid REFERENCES gov_arquivos);
CREATE FUNCTION rh_saida() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE a rh_admissoes%ROWTYPE;
BEGIN
 SELECT * INTO a FROM rh_admissoes WHERE vinculo=NEW.id;
 IF a.id IS NOT NULL AND a.encerrada IS NULL AND NEW.fim IS NOT NULL AND NEW.fim<=current_date THEN
 UPDATE rh_admissoes SET encerrada=now() WHERE id=a.id;
 INSERT INTO rh_devolucoes(vinculo) VALUES(NEW.id) ON CONFLICT DO NOTHING;
 DELETE FROM sessoes WHERE usuario_id=a.usuario;
 DELETE FROM usuario_entidades WHERE usuario_id=a.usuario AND entidade_id=(SELECT entidade_id FROM rh_colaboradores WHERE id=NEW.colaborador_id);
 UPDATE usuarios SET ativo=false WHERE id=a.usuario AND NOT EXISTS(SELECT 1 FROM usuario_entidades WHERE usuario_id=a.usuario);
 UPDATE rh_ocupacoes SET fim=NEW.fim,motivo_saida='Saída com conferência de guarda' WHERE (colaborador_id=NEW.colaborador_id OR atleta_id=a.atleta) AND inicio<NEW.fim AND (fim IS NULL OR fim>NEW.fim);
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER rh_encerrar AFTER UPDATE OF fim ON rh_vinculos FOR EACH ROW EXECUTE FUNCTION rh_saida();
