CREATE UNIQUE INDEX com_chave_direito ON gov_processos(entidade,lower(dados->>'codigo'),(dados->>'temporada')) WHERE tipo='direito';
CREATE TABLE com_lotes(id uuid PRIMARY KEY REFERENCES gov_processos,entidade uuid NOT NULL REFERENCES entidades,origem text NOT NULL,hash text NOT NULL,UNIQUE(entidade,origem,hash));
CREATE TABLE com_transacoes(lote uuid REFERENCES com_lotes,entidade uuid REFERENCES entidades,origem text,ticket text,tipo text,data date,bruto numeric(14,2),taxa numeric(14,2),repasse numeric(14,2),PRIMARY KEY(entidade,origem,ticket,tipo));
CREATE TABLE com_permutas(processo uuid REFERENCES gov_processos,recebimento uuid PRIMARY KEY REFERENCES cmp_recebimentos,valor numeric(14,2) NOT NULL CHECK(valor>0));
