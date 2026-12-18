CREATE TABLE gov_arquivos(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), entidade uuid NOT NULL REFERENCES entidades, autor uuid NOT NULL REFERENCES usuarios, area text NOT NULL, finalidade text NOT NULL,nome text NOT NULL,mime text NOT NULL,hash text NOT NULL,conteudo bytea NOT NULL, criado timestamptz NOT NULL DEFAULT now());
CREATE UNIQUE INDEX gov_prova_unica ON gov_arquivos(hash) WHERE finalidade IN ('pagamento','despesa');
CREATE TABLE gov_eventos(id bigserial PRIMARY KEY,entidade uuid NOT NULL REFERENCES entidades, area text NOT NULL, alvo uuid NOT NULL,acao text NOT NULL,autor uuid NOT NULL REFERENCES usuarios,dados jsonb NOT NULL,criado timestamptz NOT NULL DEFAULT now());
CREATE INDEX ON gov_eventos(alvo,id);
CREATE TABLE gov_fatores(usuario uuid REFERENCES usuarios, passo bigint, PRIMARY KEY(usuario,passo));
CREATE TABLE gov_tentativas(usuario uuid REFERENCES usuarios,janela bigint,n int NOT NULL,PRIMARY KEY(usuario,janela));
CREATE TABLE fin_destinos(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),entidade uuid NOT NULL REFERENCES entidades,parceiro uuid NOT NULL REFERENCES parceiros, dados bytea NOT NULL,hash text NOT NULL,mascara text NOT NULL,inicio date NOT NULL,fim date NOT NULL CHECK(fim>=inicio),prova uuid NOT NULL REFERENCES gov_arquivos,autor uuid NOT NULL REFERENCES usuarios,criado timestamptz NOT NULL DEFAULT now(),estado text NOT NULL DEFAULT 'pendente' CHECK(estado IN ('pendente','validado','substituido','divergente')),revisor uuid REFERENCES usuarios,decidido timestamptz,canal text,referencia text,CHECK(revisor IS NULL OR revisor<>autor));
CREATE UNIQUE INDEX fin_destino_unico ON fin_destinos(entidade,parceiro) WHERE estado<>'substituido';
CREATE TABLE fin_autorizacoes(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),parcela uuid NOT NULL REFERENCES fin_parcelas,destino uuid NOT NULL REFERENCES fin_destinos,conta uuid NOT NULL REFERENCES contas,valor numeric(14,2) NOT NULL CHECK(valor>0),juros numeric(14,2) NOT NULL,multa numeric(14,2) NOT NULL,desconto numeric(14,2) NOT NULL,forma text NOT NULL CHECK(forma IN('pix','transferencia','boleto')),pedido_por uuid NOT NULL REFERENCES usuarios,criado timestamptz NOT NULL DEFAULT now(),assinatura text NOT NULL,justificativa text NOT NULL,estado text NOT NULL DEFAULT 'pendente' CHECK(estado IN ('pendente','negada','autorizada','invalidada','executada')),decisor uuid REFERENCES usuarios,decisao_em timestamptz,baixa uuid UNIQUE REFERENCES fin_baixas,prova uuid UNIQUE, CHECK(decisor IS NULL OR decisor<>pedido_por),CHECK((estado='executada')=(baixa IS NOT NULL)));
CREATE UNIQUE INDEX fin_uma_decisao ON fin_autorizacoes(parcela) WHERE estado IN ('pendente','autorizada');
CREATE TABLE fin_correcoes(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), entidade uuid NOT NULL REFERENCES entidades,parceiro uuid NOT NULL REFERENCES parceiros,protocolo text NOT NULL,texto text NOT NULL,autor uuid NOT NULL REFERENCES usuarios,criado timestamptz NOT NULL DEFAULT now(),situacao text NOT NULL DEFAULT 'rascunho');
CREATE TABLE fin_previa_extrato(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),conta uuid NOT NULL REFERENCES contas,autor uuid NOT NULL REFERENCES usuarios,criado timestamptz DEFAULT now(),arquivo text NOT NULL,hash text NOT NULL,conteudo bytea,erro text,extrato uuid REFERENCES fin_extratos);
CREATE TABLE fin_agencias(parceiro uuid PRIMARY KEY REFERENCES parceiros,autor uuid NOT NULL REFERENCES usuarios,ato text NOT NULL);
CREATE TRIGGER eventos_fixos BEFORE UPDATE OR DELETE ON gov_eventos FOR EACH ROW EXECUTE FUNCTION fin_linhas_imutaveis();
CREATE TRIGGER arquivos_fixos BEFORE UPDATE OR DELETE ON gov_arquivos FOR EACH ROW EXECUTE FUNCTION fin_linhas_imutaveis();
CREATE TRIGGER agencias_fixas BEFORE UPDATE OR DELETE ON fin_agencias FOR EACH ROW EXECUTE FUNCTION fin_linhas_imutaveis();
CREATE VIEW fin_caixa_contas AS
 SELECT c.id,c.nome,c.entidade_id,c.ativo,c.finalidade,c.verificada_em,c.saldo_validado,c.data_saldo_inicial,
 CASE WHEN c.saldo_validado AND c.data_saldo_inicial IS NOT NULL THEN c.saldo_inicial+coalesce((SELECT sum(x.valor) FROM fin_extrato_linhas x WHERE x.conta_id=c.id AND x.situacao='conciliado' AND x.data>=c.data_saldo_inicial),0) END conciliado,
 (SELECT max(e.criado_em) FROM fin_extratos e WHERE e.conta_id=c.id) atualizado,
 (SELECT count(*) FROM fin_extrato_linhas x WHERE x.conta_id=c.id AND x.situacao='pendente') pendentes
 FROM contas c;
