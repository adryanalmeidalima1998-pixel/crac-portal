-- Metadados de elegibilidade. Não cria lançamentos nem presume classificação do histórico.
ALTER TABLE fin_fontes ADD COLUMN autoridade text CHECK(autoridade IN ('admin','presidencia')),
 ADD COLUMN autorizacao_ref text;
ALTER TABLE fin_rubricas ADD COLUMN programa text, ADD COLUMN gasto text;
ALTER TABLE fin_fonte_rateios ADD COLUMN programa text, ADD COLUMN gasto text,
 ADD COLUMN rubrica_caixa_id uuid REFERENCES fin_rubricas(id);
ALTER TABLE fin_rubrica_aditivos ADD COLUMN versao bigint GENERATED ALWAYS AS IDENTITY;
CREATE TABLE fin_adiantamentos (
 titulo_id uuid PRIMARY KEY REFERENCES fin_titulos(id), pedido_id uuid NOT NULL REFERENCES cmp_pedidos(id),
 limite numeric(14,2) NOT NULL CHECK(limite>0), evidencia text NOT NULL, autor uuid NOT NULL REFERENCES usuarios(id),
 criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX fin_adiantamentos_pedido ON fin_adiantamentos(pedido_id);
CREATE FUNCTION fin_regra_aditivo() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE f fin_fontes; destino fin_rubricas;
BEGIN
 SELECT * INTO f FROM fin_fontes WHERE id=NEW.fonte_id FOR UPDATE;
 SELECT * INTO destino FROM fin_rubricas WHERE id=NEW.rubrica_para;
 IF f.status <> 'ativa' OR NEW.vigencia NOT BETWEEN f.inicio AND f.fim OR
 destino.fonte_id IS DISTINCT FROM f.id OR
 (NEW.rubrica_de IS NOT NULL AND NOT EXISTS(SELECT 1 FROM fin_rubricas WHERE id=NEW.rubrica_de AND fonte_id=f.id AND programa IS NOT DISTINCT FROM destino.programa))
 OR f.autoridade IS NULL OR NOT EXISTS(SELECT 1 FROM usuarios WHERE id=NEW.aprovado_por AND ativo AND perfil=f.autoridade)
 THEN RAISE EXCEPTION 'Confira autorização, objeto, vigência e rubricas do termo'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER fin_regra_aditivo BEFORE INSERT ON fin_rubrica_aditivos FOR EACH ROW EXECUTE FUNCTION fin_regra_aditivo();
CREATE FUNCTION fin_linhas_imutaveis() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Registro histórico imutável. Use estorno ou novo ato.'; END $$;
CREATE TRIGGER fin_aditivo_historico BEFORE UPDATE OR DELETE ON fin_rubrica_aditivos FOR EACH ROW EXECUTE FUNCTION fin_linhas_imutaveis();
CREATE TRIGGER fin_rateio_historico BEFORE UPDATE OR DELETE ON fin_fonte_rateios FOR EACH ROW EXECUTE FUNCTION fin_linhas_imutaveis();
CREATE TRIGGER fin_baixa_historico BEFORE UPDATE OR DELETE ON fin_fonte_baixas FOR EACH ROW EXECUTE FUNCTION fin_linhas_imutaveis();
CREATE FUNCTION fin_objeto_rateio() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.rubrica_caixa_id IS NOT NULL AND (NEW.tipo='despesa' OR NOT EXISTS(SELECT 1 FROM fin_rubricas WHERE id=NEW.rubrica_caixa_id AND fonte_id=NEW.fonte_id))
 THEN RAISE EXCEPTION 'Atribuição de caixa incompatível'; END IF;
 IF NEW.tipo='despesa' AND NOT EXISTS(SELECT 1 FROM fin_rubricas k WHERE k.id=NEW.rubrica_id AND k.programa IS NOT DISTINCT FROM NEW.programa AND k.gasto IS NOT DISTINCT FROM NEW.gasto)
 THEN RAISE EXCEPTION 'Objeto ou tipo de gasto incompatível'; END IF;
 IF EXISTS(SELECT 1 FROM fin_fonte_rateios r WHERE (r.pedido_id=NEW.pedido_id OR r.titulo_id=NEW.titulo_id OR r.lancamento_id=NEW.lancamento_id)
 AND (r.programa IS DISTINCT FROM NEW.programa OR r.gasto IS DISTINCT FROM NEW.gasto OR r.tipo<>NEW.tipo)) THEN RAISE EXCEPTION 'Não misture objetos na mesma origem'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER fin_objeto_rateio BEFORE INSERT ON fin_fonte_rateios FOR EACH ROW EXECUTE FUNCTION fin_objeto_rateio();
-- Caixa derivado somente de fatos do livro existente.
CREATE VIEW fin_movimento_fonte AS
 SELECT r.fonte_id,coalesce(r.rubrica_id,r.rubrica_caixa_id) rubrica,r.tipo,b.data_baixa dia,x.valor,b.lancamento_id
 FROM fin_fonte_baixas x JOIN fin_fonte_rateios r ON r.id=x.rateio_id JOIN fin_baixas b ON b.id=x.baixa_id WHERE b.estornada_em IS NULL
 UNION ALL SELECT r.fonte_id,coalesce(r.rubrica_id,r.rubrica_caixa_id),r.tipo,l.pagamento,r.valor,l.id
 FROM fin_fonte_rateios r JOIN lancamentos l ON l.id=r.lancamento_id WHERE l.situacao='realizado';
CREATE FUNCTION fin_checar_caixa(f uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
 PERFORM 1 FROM fin_fontes WHERE id=f FOR UPDATE;
 IF EXISTS(SELECT 1 FROM (SELECT sum(sum(CASE WHEN tipo IN ('liberacao','rendimento') THEN valor ELSE -valor END)) OVER(ORDER BY dia) saldo FROM fin_movimento_fonte WHERE fonte_id=f GROUP BY dia) s WHERE saldo<0)
 THEN RAISE EXCEPTION 'Fonte sem caixa na data da operação'; END IF;
END $$;
CREATE FUNCTION fin_integridade_baixa() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE f uuid;
BEGIN
 IF EXISTS(SELECT 1 FROM fin_parcelas pc JOIN fin_titulos t ON t.id=pc.titulo_id JOIN fin_fonte_rateios r ON r.titulo_id=t.id OR r.pedido_id IN (
 SELECT pedido_id FROM cmp_recebimentos WHERE t.origem_tipo='documento_fiscal' AND documento_fiscal_id::text=t.origem_id AND status='confirmado'
 UNION SELECT pedido_id FROM fin_adiantamentos WHERE titulo_id=t.id) WHERE pc.id=NEW.parcela_id)
 AND (SELECT sum(valor) FROM fin_fonte_baixas WHERE baixa_id=NEW.id) IS DISTINCT FROM NEW.valor THEN RAISE EXCEPTION 'Baixa sem rateio integral'; END IF;
 FOR f IN SELECT DISTINCT r.fonte_id FROM fin_fonte_baixas x JOIN fin_fonte_rateios r ON r.id=x.rateio_id WHERE x.baixa_id=NEW.id ORDER BY 1 LOOP
 IF (SELECT status FROM fin_fontes WHERE id=f FOR UPDATE)<>'ativa' THEN RAISE EXCEPTION 'Fonte encerrada'; END IF;
 PERFORM fin_checar_caixa(f);
 END LOOP;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER fin_integridade_baixa AFTER INSERT OR UPDATE OF estornada_em ON fin_baixas DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION fin_integridade_baixa();
CREATE OR REPLACE FUNCTION fin_validar_baixa_conta_fonte() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.conta_id IS NOT NULL AND EXISTS(SELECT 1 FROM contas c WHERE c.id=NEW.conta_id AND c.finalidade='fomento')
 AND NOT EXISTS (
 SELECT 1 FROM fin_parcelas p JOIN fin_titulos t ON t.id=p.titulo_id JOIN fin_fonte_rateios r ON r.titulo_id=t.id OR r.pedido_id IN(SELECT rec.pedido_id FROM cmp_recebimentos rec WHERE rec.documento_fiscal_id::text=t.origem_id AND t.origem_tipo='documento_fiscal' AND rec.status='confirmado' UNION SELECT pedido_id FROM fin_adiantamentos WHERE titulo_id=t.id)
 JOIN fin_fontes f ON f.id=r.fonte_id WHERE p.id=NEW.parcela_id AND f.conta_id=NEW.conta_id AND f.status='ativa'
 ) THEN RAISE EXCEPTION 'Conta de fomento exige rateio autorizado para a origem'; END IF;
 RETURN NEW;
END $$;
CREATE OR REPLACE FUNCTION fin_validar_baixa_rateada() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE rec_rateio record; rec_baixa record; ja numeric;
BEGIN
 SELECT r.*,f.conta_id,f.status INTO rec_rateio FROM fin_fonte_rateios r JOIN fin_fontes f ON f.id=r.fonte_id WHERE r.id=NEW.rateio_id FOR UPDATE OF f;
 SELECT b.conta_id,b.valor,b.juros,b.multa,b.desconto,p.titulo_id,t.origem_tipo,t.origem_id INTO rec_baixa FROM fin_baixas b JOIN fin_parcelas p ON p.id=b.parcela_id JOIN fin_titulos t ON t.id=p.titulo_id WHERE b.id=NEW.baixa_id;
 IF rec_baixa.conta_id IS DISTINCT FROM rec_rateio.conta_id OR rec_rateio.status<>'ativa' OR rec_baixa.juros<>0 OR rec_baixa.multa<>0 OR rec_baixa.desconto<>0 OR NOT
  (COALESCE(rec_rateio.titulo_id=rec_baixa.titulo_id,false) OR EXISTS(SELECT 1 FROM fin_adiantamentos a WHERE a.titulo_id=rec_baixa.titulo_id AND a.pedido_id=rec_rateio.pedido_id) OR (rec_rateio.pedido_id IS NOT NULL AND rec_baixa.origem_tipo='documento_fiscal' AND EXISTS(SELECT 1 FROM cmp_recebimentos x WHERE x.pedido_id=rec_rateio.pedido_id AND x.documento_fiscal_id::text=rec_baixa.origem_id AND x.status='confirmado'))) THEN RAISE EXCEPTION 'Baixa não pertence à origem/conta da fonte'; END IF;
 IF rec_rateio.rubrica_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM fin_rubricas k JOIN fin_baixas b ON b.id=NEW.baixa_id JOIN fin_parcelas pc ON pc.id=b.parcela_id JOIN fin_titulos t ON t.id=pc.titulo_id JOIN fin_fontes f ON f.id=k.fonte_id
 WHERE k.id=rec_rateio.rubrica_id AND b.data_baixa BETWEEN k.inicio AND k.fim AND b.data_baixa BETWEEN f.inicio AND f.fim AND t.entidade_id=f.entidade_id AND t.natureza_id=k.natureza_id AND (k.beneficiario_id IS NULL OR k.beneficiario_id=t.parceiro_id)
 AND (rec_rateio.pedido_id IS NULL AND t.centro_custo_id=k.centro_id OR EXISTS(SELECT 1 FROM cmp_pedidos p JOIN cmp_pedido_itens i ON i.pedido_id=p.id JOIN cmp_pedido_rateios a ON a.pedido_item_id=i.id WHERE p.id=rec_rateio.pedido_id AND p.status IN ('aprovado','enviado') AND p.fornecedor_id=t.parceiro_id AND a.centro_custo_id=k.centro_id))) THEN RAISE EXCEPTION 'Pagamento incompatível com a rubrica'; END IF;
 SELECT COALESCE(sum(x.valor),0) INTO ja FROM fin_fonte_baixas x JOIN fin_baixas b ON b.id=x.baixa_id WHERE x.rateio_id=rec_rateio.id AND b.estornada_em IS NULL;
 IF ja+NEW.valor>rec_rateio.valor THEN RAISE EXCEPTION 'Baixa excede rateio'; END IF;
 RETURN NEW;
END $$;
