ALTER TABLE usuarios DROP CONSTRAINT usuarios_perfil_check;
ALTER TABLE usuarios ADD CONSTRAINT usuarios_perfil_check CHECK (perfil IN
 ('admin','presidencia','financeiro','executivo','saude','comissao','administrativo','compras','almoxarifado','juridico','comercial','nutricao','cozinha','fisiologia','rh','alojamento','comunicacao'));
CREATE TABLE rh_vinculos (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), pessoa uuid NOT NULL REFERENCES parceiros,
 setor text NOT NULL, funcao text NOT NULL, inicio date NOT NULL, fim date CHECK(fim>=inicio), UNIQUE(pessoa,setor,funcao,inicio)
);
CREATE TABLE rh_documentos (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), pessoa uuid NOT NULL REFERENCES parceiros,
 nome text NOT NULL, validade date, arquivo bytea NOT NULL, criado_por uuid NOT NULL REFERENCES usuarios
);
CREATE TABLE rh_parametros (id boolean PRIMARY KEY CHECK(id), alerta_dias integer NOT NULL CHECK(alerta_dias BETWEEN 0 AND 365));
INSERT INTO rh_parametros VALUES(true,30);
CREATE TABLE rh_escalas (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), vinculo uuid NOT NULL REFERENCES rh_vinculos,
 equipe text NOT NULL, local text NOT NULL, inicio timestamp NOT NULL, fim timestamp NOT NULL CHECK(fim>inicio)
);
CREATE TABLE rh_quartos (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), imovel uuid NOT NULL REFERENCES pat_imoveis,
 nome text NOT NULL, capacidade integer NOT NULL CHECK(capacidade>0), UNIQUE(imovel,nome)
);
CREATE TABLE rh_ocupacoes (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), quarto uuid NOT NULL REFERENCES rh_quartos,
 pessoa uuid NOT NULL REFERENCES parceiros, inicio date NOT NULL, saida date CHECK(saida>=inicio), criado_por uuid NOT NULL REFERENCES usuarios
);
CREATE INDEX rh_ocupacoes_quarto ON rh_ocupacoes(quarto,inicio,saida);
CREATE INDEX rh_ocupacoes_pessoa ON rh_ocupacoes(pessoa,inicio,saida);
