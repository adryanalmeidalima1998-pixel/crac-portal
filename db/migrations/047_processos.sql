CREATE TABLE gov_designacoes(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),entidade uuid NOT NULL REFERENCES entidades,usuario uuid NOT NULL REFERENCES usuarios,funcao text NOT NULL,parceiro uuid REFERENCES parceiros,inicio date NOT NULL,fim date NOT NULL CHECK(fim>=inicio),teto numeric(14,2) NOT NULL CHECK(teto>=0),ato text NOT NULL CHECK(length(ato)>6),revogada timestamptz);
CREATE TABLE gov_processos(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),entidade uuid NOT NULL REFERENCES entidades,tipo text NOT NULL,autor uuid NOT NULL REFERENCES usuarios,estado text NOT NULL,versao integer NOT NULL DEFAULT 1,dados jsonb NOT NULL,criado timestamptz NOT NULL DEFAULT now(),atualizado timestamptz NOT NULL DEFAULT now(),guardar_ate date NOT NULL DEFAULT (current_date+interval '5 years'));
CREATE INDEX ON gov_processos(entidade,tipo,estado);
CREATE TABLE fin_reembolsos(id uuid PRIMARY KEY REFERENCES gov_processos,documento uuid NOT NULL UNIQUE REFERENCES fin_documentos_fiscais,beneficiario uuid NOT NULL REFERENCES parceiros, titulo uuid UNIQUE REFERENCES fin_titulos);
ALTER TABLE fin_titulos DROP CONSTRAINT fin_titulos_origem_tipo_check;
ALTER TABLE fin_titulos ADD CHECK(origem_tipo IN ('manual','folha','contrato','pedido_compra','patrocinio','importacao','documento_fiscal','reembolso'));
CREATE UNIQUE INDEX fin_origem_reembolso ON fin_titulos(origem_id) WHERE origem_tipo='reembolso';
CREATE FUNCTION fin_bloquear_nota_reembolso() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 PERFORM 1 FROM fin_documentos_fiscais WHERE id=NEW.documento_fiscal_id FOR UPDATE;
 IF EXISTS(SELECT 1 FROM fin_reembolsos WHERE documento=NEW.documento_fiscal_id) THEN RAISE EXCEPTION 'Nota já utilizada em reembolso'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER fin_uso_nota BEFORE INSERT OR UPDATE OF documento_fiscal_id ON cmp_recebimentos FOR EACH ROW EXECUTE FUNCTION fin_bloquear_nota_reembolso();
CREATE TABLE gov_hashes(hash text PRIMARY KEY,origem uuid NOT NULL);
INSERT INTO gov_hashes SELECT hash,id FROM fin_dossie WHERE finalidade='original' AND documento_id IS NOT NULL ON CONFLICT DO NOTHING;
CREATE FUNCTION gov_prova_exclusiva() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN INSERT INTO gov_hashes VALUES(NEW.hash,NEW.id);RETURN NEW;END $$;
CREATE TRIGGER gov_nf BEFORE INSERT ON fin_dossie FOR EACH ROW WHEN (NEW.finalidade IN('original','comprovante') AND NEW.documento_id IS NOT NULL) EXECUTE FUNCTION gov_prova_exclusiva();
CREATE TRIGGER gov_nf_r BEFORE INSERT ON gov_arquivos FOR EACH ROW WHEN (NEW.finalidade IN ('despesa','pagamento')) EXECUTE FUNCTION gov_prova_exclusiva();
