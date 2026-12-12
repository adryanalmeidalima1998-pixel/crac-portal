-- Classificação de origens financeiras, não um novo livro-caixa.
CREATE TABLE IF NOT EXISTS fin_fontes (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), entidade_id uuid NOT NULL REFERENCES entidades(id), nome text NOT NULL,
 tipo text NOT NULL CHECK(tipo IN ('proprio','patrocinio','venda','bilheteria','socio','fomento','outro')),
 inicio date NOT NULL, fim date NOT NULL CHECK(fim>=inicio), restricoes text NOT NULL,
 conta_id uuid NOT NULL REFERENCES contas(id), status text NOT NULL DEFAULT 'rascunho' CHECK(status IN ('rascunho','ativa','encerrada')),
 evidencia text, criado_por uuid NOT NULL REFERENCES usuarios(id), aprovado_por uuid REFERENCES usuarios(id), aprovado_em timestamptz,
 UNIQUE(entidade_id,nome), CHECK(status='rascunho' OR (aprovado_por IS NOT NULL AND aprovado_em IS NOT NULL AND evidencia IS NOT NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS fin_fontes_conta_fomento_uq ON fin_fontes(conta_id) WHERE tipo='fomento' AND status='ativa';
CREATE TABLE IF NOT EXISTS fin_instrumentos (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), fonte_id uuid NOT NULL UNIQUE REFERENCES fin_fontes(id), numero text NOT NULL,
 orgao text NOT NULL, fundamento text NOT NULL, objeto text NOT NULL, plano_trabalho text NOT NULL, metas text NOT NULL, beneficiarios text NOT NULL,
 contrapartidas text NOT NULL, valor_aprovado numeric(14,2) NOT NULL CHECK(valor_aprovado>=0), responsavel text NOT NULL, documento_ref text NOT NULL
);
CREATE TABLE IF NOT EXISTS fin_desembolsos (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), fonte_id uuid NOT NULL REFERENCES fin_fontes(id), previsto_em date NOT NULL,
 valor numeric(14,2) NOT NULL CHECK(valor>0), condicao text NOT NULL, referencia text NOT NULL, UNIQUE(fonte_id,referencia)
);
CREATE TABLE IF NOT EXISTS fin_rubricas (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), fonte_id uuid NOT NULL REFERENCES fin_fontes(id), nome text NOT NULL,
 centro_id uuid NOT NULL REFERENCES centros_custo(id), natureza_id uuid NOT NULL REFERENCES categorias(id),
 inicio date NOT NULL,fim date NOT NULL CHECK(fim>=inicio), beneficiario_id uuid REFERENCES parceiros(id),
 tipos text[] NOT NULL CHECK(cardinality(tipos)>0 AND tipos<@ARRAY['pedido','titulo','lancamento']::text[]),
 valor_original numeric(14,2) NOT NULL CHECK(valor_original>=0), evidencia text NOT NULL,
 UNIQUE(fonte_id,nome)
);
CREATE TABLE IF NOT EXISTS fin_rubrica_aditivos (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), fonte_id uuid NOT NULL REFERENCES fin_fontes(id),
 rubrica_de uuid REFERENCES fin_rubricas(id), rubrica_para uuid NOT NULL REFERENCES fin_rubricas(id),
 valor numeric(14,2) NOT NULL CHECK(valor>0), vigencia date NOT NULL, motivo text NOT NULL, evidencia text NOT NULL,
 aprovado_por uuid NOT NULL REFERENCES usuarios(id), criado_em timestamptz NOT NULL DEFAULT now(), chave uuid NOT NULL UNIQUE,
 CHECK(rubrica_de IS DISTINCT FROM rubrica_para)
);
CREATE TABLE IF NOT EXISTS fin_fonte_rateios (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), fonte_id uuid NOT NULL REFERENCES fin_fontes(id),
 rubrica_id uuid REFERENCES fin_rubricas(id), pedido_id uuid REFERENCES cmp_pedidos(id), titulo_id uuid REFERENCES fin_titulos(id), lancamento_id uuid REFERENCES lancamentos(id),
 tipo text NOT NULL CHECK(tipo IN ('despesa','liberacao','rendimento','restituicao')),
 valor numeric(14,2) NOT NULL CHECK(valor>0), evidencia text NOT NULL, criado_por uuid NOT NULL REFERENCES usuarios(id), criado_em timestamptz NOT NULL DEFAULT now(),
 CHECK(num_nonnulls(pedido_id,titulo_id,lancamento_id)=1), CHECK((tipo='despesa')=(rubrica_id IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS fin_rateio_pedido_idx ON fin_fonte_rateios(pedido_id);
CREATE INDEX IF NOT EXISTS fin_rateio_titulo_idx ON fin_fonte_rateios(titulo_id);
CREATE INDEX IF NOT EXISTS fin_rateio_lanc_idx ON fin_fonte_rateios(lancamento_id);
CREATE INDEX IF NOT EXISTS fin_rateio_fonte_idx ON fin_fonte_rateios(fonte_id,rubrica_id);
CREATE TABLE IF NOT EXISTS fin_fonte_baixas (
 baixa_id uuid NOT NULL REFERENCES fin_baixas(id),rateio_id uuid NOT NULL REFERENCES fin_fonte_rateios(id),
 valor numeric(14,2) NOT NULL CHECK(valor>0),PRIMARY KEY(baixa_id,rateio_id)
);
-- Fonte pública exige conta exclusiva; uma conta de fomento não pode receber baixa não classificada.
CREATE OR REPLACE FUNCTION fin_validar_baixa_conta_fonte() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.conta_id IS NOT NULL AND EXISTS(SELECT 1 FROM contas c WHERE c.id=NEW.conta_id AND c.finalidade='fomento')
 AND NOT EXISTS (
 SELECT 1 FROM fin_parcelas p JOIN fin_titulos t ON t.id=p.titulo_id JOIN fin_fonte_rateios r ON r.titulo_id=t.id OR r.pedido_id IN(SELECT rec.pedido_id FROM cmp_recebimentos rec WHERE rec.documento_fiscal_id::text=t.origem_id AND t.origem_tipo='documento_fiscal' AND rec.status='confirmado')
 JOIN fin_fontes f ON f.id=r.fonte_id WHERE p.id=NEW.parcela_id AND f.conta_id=NEW.conta_id AND f.status='ativa'
 ) THEN RAISE EXCEPTION 'Conta de fomento exige rateio autorizado para a origem'; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS fin_baixa_conta_fonte ON fin_baixas;
CREATE TRIGGER fin_baixa_conta_fonte BEFORE INSERT ON fin_baixas FOR EACH ROW EXECUTE FUNCTION fin_validar_baixa_conta_fonte();
CREATE OR REPLACE FUNCTION fin_validar_lancamento_conta_fonte() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.conta_id IS NOT NULL AND NEW.origem IS DISTINCT FROM 'baixa_titulo' AND NEW.situacao<>'cancelado'
 AND EXISTS(SELECT 1 FROM contas c WHERE c.id=NEW.conta_id AND c.finalidade='fomento') THEN
 RAISE EXCEPTION 'Conta de fomento exige operação pelo título classificado';
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS fin_lancamento_conta_fonte ON lancamentos;
CREATE TRIGGER fin_lancamento_conta_fonte BEFORE INSERT OR UPDATE OF conta_id,situacao,valor ON lancamentos FOR EACH ROW EXECUTE FUNCTION fin_validar_lancamento_conta_fonte();
-- Validação de integridade também no banco; a aplicação fornece mensagens e controle de perfil.
CREATE OR REPLACE FUNCTION fin_validar_rateio_fonte() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE f record; k record; o record; usados numeric; limite numeric;
BEGIN
 SELECT * INTO f FROM fin_fontes WHERE id=NEW.fonte_id FOR UPDATE;
 IF f.status IS DISTINCT FROM 'ativa' THEN RAISE EXCEPTION 'Fonte não ativa'; END IF;
 IF NEW.pedido_id IS NOT NULL THEN
  SELECT p.entidade_id,p.data_pedido data,p.fornecedor_id parceiro,NULL::uuid centro,(SELECT natureza_padrao_id FROM cmp_parametros WHERE id) natureza,'despesa' tipo,'pedido' origem,NULL::uuid conta,p.status estado INTO o FROM cmp_pedidos p WHERE p.id=NEW.pedido_id;
 ELSIF NEW.titulo_id IS NOT NULL THEN
  SELECT t.entidade_id,t.competencia data,t.parceiro_id parceiro,t.centro_custo_id centro,t.natureza_id natureza,CASE WHEN t.tipo='pagar' THEN 'despesa' ELSE 'receita' END tipo,'titulo' origem,NULL::uuid conta,CASE WHEN t.cancelado_em IS NULL AND t.origem_tipo<>'documento_fiscal' THEN 'aberto' ELSE 'cancelado' END estado INTO o FROM fin_titulos t WHERE t.id=NEW.titulo_id;
 ELSE
  SELECT s.entidade_id,l.competencia data,NULL::uuid parceiro,l.centro_custo_id centro,l.categoria_id natureza,l.tipo,'lancamento' origem,l.conta_id conta,CASE WHEN l.origem IS NULL THEN l.situacao ELSE 'cancelado' END estado INTO o FROM lancamentos l JOIN fin_lancamentos_escopo s ON s.id=l.id WHERE l.id=NEW.lancamento_id;
 END IF;
 IF o.entidade_id IS DISTINCT FROM f.entidade_id OR o.estado IN ('cancelado','recusado') OR o.data<f.inicio OR (o.data>f.fim AND NEW.tipo<>'restituicao')
 OR (o.tipo='receita') IS DISTINCT FROM (NEW.tipo IN ('liberacao','rendimento')) OR (o.origem='pedido' AND NEW.tipo<>'despesa') OR (o.origem='lancamento' AND o.conta IS DISTINCT FROM f.conta_id) THEN
  RAISE EXCEPTION 'Origem incompatível com a fonte';
 END IF;
 IF NEW.rubrica_id IS NOT NULL THEN
  SELECT * INTO k FROM fin_rubricas WHERE id=NEW.rubrica_id FOR UPDATE;
  IF k.fonte_id IS DISTINCT FROM f.id OR o.data NOT BETWEEN k.inicio AND k.fim OR NOT(o.origem=ANY(k.tipos)) OR k.natureza_id IS DISTINCT FROM o.natureza
    OR (k.beneficiario_id IS NOT NULL AND k.beneficiario_id IS DISTINCT FROM o.parceiro)
    OR (o.origem<>'pedido' AND k.centro_id IS DISTINCT FROM o.centro)
    OR (o.origem='pedido' AND NOT EXISTS(SELECT 1 FROM cmp_pedido_rateios pr JOIN cmp_pedido_itens pi ON pi.id=pr.pedido_item_id WHERE pi.pedido_id=NEW.pedido_id AND pr.centro_custo_id=k.centro_id)) THEN
   RAISE EXCEPTION 'Rubrica incompatível com a origem';
  END IF;
  SELECT k.valor_original+COALESCE(sum(a.valor) FILTER(WHERE a.rubrica_para=k.id),0)-COALESCE(sum(a.valor) FILTER(WHERE a.rubrica_de=k.id),0) INTO limite FROM fin_rubrica_aditivos a WHERE a.vigencia<=o.data AND a.fonte_id=f.id;
  SELECT COALESCE(sum(r.valor),0) INTO usados FROM fin_fonte_rateios r LEFT JOIN cmp_pedidos p ON p.id=r.pedido_id LEFT JOIN fin_titulos t ON t.id=r.titulo_id LEFT JOIN lancamentos l ON l.id=r.lancamento_id WHERE r.rubrica_id=k.id AND (p.id IS NOT NULL AND p.status NOT IN ('cancelado','recusado') OR t.id IS NOT NULL AND t.cancelado_em IS NULL OR l.id IS NOT NULL AND l.situacao<>'cancelado');
  IF usados+NEW.valor>limite THEN RAISE EXCEPTION 'Orçamento da rubrica insuficiente'; END IF;
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS fin_rateio_validar ON fin_fonte_rateios;
CREATE TRIGGER fin_rateio_validar BEFORE INSERT ON fin_fonte_rateios FOR EACH ROW EXECUTE FUNCTION fin_validar_rateio_fonte();
CREATE OR REPLACE FUNCTION fin_rateio_total_exato() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE total numeric; soma numeric;
BEGIN
 IF NEW.pedido_id IS NOT NULL THEN SELECT p.total INTO total FROM cmp_pedidos p WHERE p.id=NEW.pedido_id; SELECT sum(r.valor) INTO soma FROM fin_fonte_rateios r WHERE r.pedido_id=NEW.pedido_id;
 ELSIF NEW.titulo_id IS NOT NULL THEN SELECT t.valor_total INTO total FROM fin_titulos t WHERE t.id=NEW.titulo_id; SELECT sum(r.valor) INTO soma FROM fin_fonte_rateios r WHERE r.titulo_id=NEW.titulo_id;
 ELSE SELECT l.valor INTO total FROM lancamentos l WHERE l.id=NEW.lancamento_id; SELECT sum(r.valor) INTO soma FROM fin_fonte_rateios r WHERE r.lancamento_id=NEW.lancamento_id; END IF;
 IF soma IS DISTINCT FROM total THEN RAISE EXCEPTION 'Rateio de fonte deve fechar centavo a centavo'; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS fin_rateio_total ON fin_fonte_rateios;
CREATE CONSTRAINT TRIGGER fin_rateio_total AFTER INSERT ON fin_fonte_rateios DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION fin_rateio_total_exato();
CREATE OR REPLACE FUNCTION fin_validar_baixa_rateada() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE rec_rateio record; rec_baixa record; ja numeric;
BEGIN
 SELECT r.*,f.conta_id,f.status INTO rec_rateio FROM fin_fonte_rateios r JOIN fin_fontes f ON f.id=r.fonte_id WHERE r.id=NEW.rateio_id FOR UPDATE OF f;
 SELECT b.conta_id,b.valor,b.juros,b.multa,b.desconto,p.titulo_id,t.origem_tipo,t.origem_id INTO rec_baixa FROM fin_baixas b JOIN fin_parcelas p ON p.id=b.parcela_id JOIN fin_titulos t ON t.id=p.titulo_id WHERE b.id=NEW.baixa_id;
 IF rec_baixa.conta_id IS DISTINCT FROM rec_rateio.conta_id OR rec_rateio.status<>'ativa' OR rec_baixa.juros<>0 OR rec_baixa.multa<>0 OR rec_baixa.desconto<>0 OR NOT
  (COALESCE(rec_rateio.titulo_id=rec_baixa.titulo_id,false) OR (rec_rateio.pedido_id IS NOT NULL AND rec_baixa.origem_tipo='documento_fiscal' AND EXISTS(SELECT 1 FROM cmp_recebimentos x WHERE x.pedido_id=rec_rateio.pedido_id AND x.documento_fiscal_id::text=rec_baixa.origem_id AND x.status='confirmado'))) THEN RAISE EXCEPTION 'Baixa não pertence à origem/conta da fonte'; END IF;
 SELECT COALESCE(sum(x.valor),0) INTO ja FROM fin_fonte_baixas x JOIN fin_baixas b ON b.id=x.baixa_id WHERE x.rateio_id=rec_rateio.id AND b.estornada_em IS NULL;
 IF ja+NEW.valor>rec_rateio.valor THEN RAISE EXCEPTION 'Baixa excede rateio'; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS fin_baixa_rateio_validar ON fin_fonte_baixas;
CREATE TRIGGER fin_baixa_rateio_validar BEFORE INSERT ON fin_fonte_baixas FOR EACH ROW EXECUTE FUNCTION fin_validar_baixa_rateada();
CREATE OR REPLACE FUNCTION fin_baixa_total_exato() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM fin_fonte_baixas x JOIN fin_baixas b ON b.id=x.baixa_id WHERE x.baixa_id=NEW.baixa_id GROUP BY b.id HAVING sum(x.valor)<>b.valor) THEN RAISE EXCEPTION 'Rateio da baixa não fecha'; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS fin_baixa_rateio_total ON fin_fonte_baixas;
CREATE CONSTRAINT TRIGGER fin_baixa_rateio_total AFTER INSERT ON fin_fonte_baixas DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION fin_baixa_total_exato();
