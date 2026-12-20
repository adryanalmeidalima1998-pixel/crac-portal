ALTER TABLE usuarios DROP CONSTRAINT usuarios_perfil_check;
ALTER TABLE usuarios ADD CONSTRAINT usuarios_perfil_check CHECK (perfil IN
 ('admin','presidencia','financeiro','executivo','saude','comissao','administrativo','compras','almoxarifado','juridico','comercial','nutricao','cozinha','fisiologia','fisioterapia','vice','tesouraria','auxiliar','supervisor','pagamentos'));
CREATE TABLE rotina_protocolos(
 id uuid PRIMARY KEY, entidade uuid NOT NULL REFERENCES entidades,
 autor uuid NOT NULL REFERENCES usuarios, classe text NOT NULL CHECK(classe IN ('mensagem','despesa','urgencia','tarefa')),
 assunto text NOT NULL, referencia text, centavos bigint, prazo date,
 criado timestamptz NOT NULL DEFAULT now(),
 CHECK(classe<>'urgencia' OR centavos IS NOT NULL AND centavos BETWEEN 1 AND 15000)
);
CREATE TABLE rotina_despachos(
 protocolo uuid REFERENCES rotina_protocolos, etapa text NOT NULL CHECK(etapa IN ('respondido','conferido','devolvido','ciente','concluido')),
 autor uuid NOT NULL REFERENCES usuarios, observacao text NOT NULL, criado timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(protocolo,etapa)
);
