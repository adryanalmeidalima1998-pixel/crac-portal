ALTER TABLE usuarios DROP CONSTRAINT usuarios_perfil_check;
ALTER TABLE usuarios ADD CONSTRAINT usuarios_perfil_check CHECK (perfil IN
 ('admin','presidencia','financeiro','executivo','saude','comissao','administrativo','compras','almoxarifado','juridico','comercial','nutricao','cozinha','fisiologia','fisioterapia'));
CREATE TABLE dm_equipes_autorizadas (
 usuario uuid REFERENCES usuarios ON DELETE CASCADE, equipe uuid REFERENCES fut_equipes ON DELETE CASCADE,
 PRIMARY KEY(usuario,equipe)
);
ALTER TABLE dm_logs ADD COLUMN equipe_atendimento uuid REFERENCES fut_equipes,
 ADD COLUMN profissional uuid REFERENCES usuarios, ADD COLUMN protocolo uuid UNIQUE;
CREATE FUNCTION invalidar_sessoes_alteradas() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.perfil IS DISTINCT FROM OLD.perfil OR NEW.ativo IS DISTINCT FROM OLD.ativo OR NEW.senha_hash IS DISTINCT FROM OLD.senha_hash AND NEW.trocar_senha THEN
 DELETE FROM sessoes WHERE usuario_id=NEW.id;
 END IF;
 IF NEW.perfil IS DISTINCT FROM OLD.perfil OR NOT NEW.ativo THEN
 DELETE FROM dm_equipes_autorizadas WHERE usuario=NEW.id;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER usuarios_invalidar AFTER UPDATE OF perfil,ativo,senha_hash ON usuarios FOR EACH ROW EXECUTE FUNCTION invalidar_sessoes_alteradas();
