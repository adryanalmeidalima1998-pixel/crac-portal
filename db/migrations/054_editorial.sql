ALTER TABLE com_conteudos ADD COLUMN versao int NOT NULL DEFAULT 1,ADD COLUMN versao_aprovada int;
UPDATE com_conteudos SET versao_aprovada=1 WHERE aprovado_por IS NOT NULL;
CREATE TABLE com_versoes(conteudo uuid REFERENCES com_conteudos,versao int NOT NULL,retrato jsonb NOT NULL,criado timestamptz DEFAULT now(),PRIMARY KEY(conteudo,versao));
CREATE FUNCTION com_revisar() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF OLD.status='publicado' THEN RAISE EXCEPTION 'Publicação preservada'; END IF;
 IF ROW(NEW.titulo,NEW.pauta,NEW.canal,NEW.previsto,NEW.jogo_id,NEW.contrapartida_id,NEW.versao) IS DISTINCT FROM ROW(OLD.titulo,OLD.pauta,OLD.canal,OLD.previsto,OLD.jogo_id,OLD.contrapartida_id,OLD.versao) THEN
 INSERT INTO com_versoes VALUES(OLD.id,OLD.versao,to_jsonb(OLD),now());
 NEW.versao=OLD.versao+1; NEW.status='producao'; NEW.aprovado_por=NULL;NEW.aprovado_em=NULL;NEW.versao_aprovada=NULL;
 END IF;
 IF NEW.status='aprovado' THEN NEW.versao_aprovada=NEW.versao;END IF;
 IF NEW.status IN('programado','publicado') AND (NEW.aprovado_por IS NULL OR NEW.versao_aprovada IS DISTINCT FROM NEW.versao) THEN RAISE EXCEPTION 'Versão sem aprovação';END IF;
 RETURN NEW;END $$;
CREATE TRIGGER com_proteger BEFORE UPDATE ON com_conteudos FOR EACH ROW EXECUTE FUNCTION com_revisar();
CREATE FUNCTION com_midia() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN UPDATE com_conteudos SET versao=versao+1 WHERE id=NEW.conteudo_id;RETURN NEW;END $$;
CREATE TRIGGER com_nova_midia AFTER INSERT ON com_conteudo_anexos FOR EACH ROW EXECUTE FUNCTION com_midia();
CREATE TABLE com_retratos(id uuid PRIMARY KEY REFERENCES gov_processos,atleta integer NOT NULL REFERENCES squad,nome text NOT NULL,posicao text,imagem bytea NOT NULL,mime text NOT NULL,hash text NOT NULL,provisoria boolean NOT NULL);
