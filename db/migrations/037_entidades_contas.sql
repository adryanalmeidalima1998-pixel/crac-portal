-- Não cadastrar números reais nem atribuir históricos automaticamente.
ALTER TABLE entidades DROP CONSTRAINT IF EXISTS entidades_cnpj_check;
ALTER TABLE entidades ADD CONSTRAINT entidades_cnpj_check CHECK(cnpj IS NULL OR cnpj ~ '^[A-Z0-9]{12}[0-9]{2}$') NOT VALID;
ALTER TABLE parceiros DROP CONSTRAINT IF EXISTS parceiros_documento_check;
ALTER TABLE parceiros ADD CONSTRAINT parceiros_documento_check CHECK(documento IS NULL OR (tipo_pessoa='PF' AND documento ~ '^[0-9]{11}$') OR (tipo_pessoa='PJ' AND documento ~ '^[A-Z0-9]{12}[0-9]{2}$')) NOT VALID;
CREATE UNIQUE INDEX IF NOT EXISTS entidades_cnpj_uq ON entidades(cnpj) WHERE cnpj IS NOT NULL;
ALTER TABLE entidades ADD COLUMN IF NOT EXISTS natureza_juridica text CHECK(natureza_juridica IN ('associacao','saf','empresa','outra'));
ALTER TABLE entidades ADD COLUMN IF NOT EXISTS endereco text;
ALTER TABLE entidades ADD COLUMN IF NOT EXISTS representante text;
ALTER TABLE entidades ADD COLUMN IF NOT EXISTS confirmada_em timestamptz;
ALTER TABLE entidades ADD COLUMN IF NOT EXISTS confirmada_por uuid REFERENCES usuarios(id);
-- CRAC histórico conserva sigla e ID. Só a identidade em análise é indicada.
INSERT INTO entidades(nome,nome_curto,tipo,natureza_juridica,ativa,observacoes)
VALUES ('Club Recreativo e Atlético Catalano SAF','CRAC SAF','outra','saf',false,'Cadastro pendente: confirmar documento e titularidade.'),
       ('CRAC Store Comercio Ltda','CRAC Store','outra','empresa',false,'Cadastro pendente: confirmar documento e titularidade.')
ON CONFLICT(nome_curto) DO NOTHING;
CREATE TABLE IF NOT EXISTS departamentos (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), codigo text NOT NULL UNIQUE, nome text NOT NULL,
 pai_id uuid REFERENCES departamentos(id), entidade_id uuid REFERENCES entidades(id), ativo boolean NOT NULL DEFAULT true
);
INSERT INTO departamentos(codigo,nome) VALUES ('FUT','Futebol profissional'),('BASE','Categorias de base'),('SAU','Saúde e performance'),('ADM','Administrativo e RH'),('LOG','Logística'),('MAN','Manutenção'),('COM','Comercial'),('MKT','Marketing'),('TV','CRAC TV'),('STORE','CRAC Store') ON CONFLICT(codigo) DO NOTHING;
INSERT INTO departamentos(codigo,nome,pai_id) SELECT x.codigo,x.nome,d.id FROM (VALUES ('MAN.ARENA','Manutenção da Arena'),('MAN.CT','Manutenção do CT')) x(codigo,nome) CROSS JOIN departamentos d WHERE d.codigo='MAN' ON CONFLICT(codigo) DO NOTHING;
UPDATE departamentos SET entidade_id=(SELECT id FROM entidades WHERE nome_curto='CRAC Store') WHERE codigo='STORE' AND entidade_id IS NULL;
ALTER TABLE centros_custo ADD COLUMN IF NOT EXISTS departamento_id uuid REFERENCES departamentos(id);
CREATE TABLE IF NOT EXISTS cfg_centro_mapeamentos (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), centro_id uuid NOT NULL REFERENCES centros_custo(id), departamento_id uuid NOT NULL REFERENCES departamentos(id),
 inicio date NOT NULL, fim date, motivo text NOT NULL, criado_por uuid NOT NULL REFERENCES usuarios(id), criado_em timestamptz NOT NULL DEFAULT now(),
 UNIQUE(centro_id,inicio),CHECK(fim IS NULL OR fim>=inicio)
);
ALTER TABLE contas ADD COLUMN IF NOT EXISTS codigo_banco text;
ALTER TABLE contas ADD COLUMN IF NOT EXISTS agencia text;
ALTER TABLE contas ADD COLUMN IF NOT EXISTS agencia_digito text;
ALTER TABLE contas ADD COLUMN IF NOT EXISTS operacao text;
ALTER TABLE contas ADD COLUMN IF NOT EXISTS numero_conta text;
ALTER TABLE contas ADD COLUMN IF NOT EXISTS conta_digito text;
ALTER TABLE contas ADD COLUMN IF NOT EXISTS tipo_conta text CHECK(tipo_conta IN ('corrente','poupanca','pagamento','outra'));
ALTER TABLE contas ADD COLUMN IF NOT EXISTS titular text;
ALTER TABLE contas ADD COLUMN IF NOT EXISTS titular_documento text CHECK(titular_documento IS NULL OR titular_documento ~ '^([0-9]{11}|[A-Z0-9]{12}[0-9]{2})$');
ALTER TABLE contas ADD COLUMN IF NOT EXISTS finalidade text CHECK(finalidade IN ('operacional','fomento','outra'));
ALTER TABLE contas ADD COLUMN IF NOT EXISTS evidencia_titularidade text;
ALTER TABLE contas ADD COLUMN IF NOT EXISTS verificada_em timestamptz;
ALTER TABLE contas ADD COLUMN IF NOT EXISTS verificada_por uuid REFERENCES usuarios(id);
ALTER TABLE contas ADD COLUMN IF NOT EXISTS saldo_validado boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX IF NOT EXISTS contas_dados_entidade_uq ON contas(entidade_id,codigo_banco,agencia,COALESCE(agencia_digito,''),COALESCE(operacao,''),numero_conta,COALESCE(conta_digito,'')) WHERE entidade_id IS NOT NULL AND codigo_banco IS NOT NULL AND agencia IS NOT NULL AND numero_conta IS NOT NULL;
INSERT INTO contas(nome,entidade_id,ativo,finalidade) SELECT 'CRAC Store - conta pendente',id,false,'operacional' FROM entidades WHERE nome_curto='CRAC Store' ON CONFLICT(nome) DO NOTHING;
ALTER TABLE lancamentos ADD COLUMN IF NOT EXISTS entidade_id uuid REFERENCES entidades(id);
CREATE INDEX IF NOT EXISTS lancamentos_entidade_idx ON lancamentos(entidade_id);
-- Sem backfill por semelhança: somente relacionamentos explícitos distinguem histórico.
CREATE OR REPLACE VIEW fin_lancamentos_escopo AS
 SELECT l.id, COALESCE(l.entidade_id,t.entidade_id,c.entidade_id) entidade_id
 FROM lancamentos l LEFT JOIN contas c ON c.id=l.conta_id
 LEFT JOIN fin_baixas b ON b.lancamento_id=l.id
 LEFT JOIN fin_parcelas p ON p.id=b.parcela_id LEFT JOIN fin_titulos t ON t.id=p.titulo_id;
