-- Sem parâmetros fictícios ou autorização retroativa.
UPDATE cmp_parametros SET pedido_direto_permitido=false,pedido_direto_limite=NULL,cotacao_a_partir_de=0,cotacoes_minimas=2;
CREATE TABLE cmp_politicas(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), entidade_id uuid NOT NULL REFERENCES entidades, fonte_id uuid REFERENCES fin_fontes,
 natureza text NOT NULL CHECK(natureza IN('material','servico')), inicio date NOT NULL, fim date NOT NULL CHECK(fim>=inicio),
 minimo numeric(14,2) NOT NULL CHECK(minimo>=0), maximo numeric(14,2) NOT NULL CHECK(maximo>=minimo),
 propostas int NOT NULL CHECK(propostas IN(2,3)), dias int NOT NULL CHECK(dias IN(15,20)), uteis boolean NOT NULL,
 base text NOT NULL CHECK(base IN('apresentacao','aceite')), feriados text[] NOT NULL,
 tesoureiro uuid REFERENCES usuarios, delegacao text, avisar uuid REFERENCES usuarios,
 referencia text NOT NULL, presidente uuid NOT NULL REFERENCES usuarios, criado_em timestamptz DEFAULT now(),
 CHECK(tesoureiro IS NULL OR length(trim(coalesce(delegacao,'')))>=5));
ALTER TABLE cmp_requisicoes ADD COLUMN destino text,ADD COLUMN fonte_id uuid REFERENCES fin_fontes,ADD COLUMN rubrica_id uuid REFERENCES fin_rubricas,ADD COLUMN vinculo text;
ALTER TABLE cmp_pedidos ADD COLUMN regra jsonb,ADD COLUMN ciencia text, ADD COLUMN ciencia_em timestamptz, ADD COLUMN excecao jsonb, ADD COLUMN revisao int NOT NULL DEFAULT 1;
ALTER TABLE cmp_cotacoes ADD COLUMN proposta jsonb;
CREATE TABLE cmp_avisos(id bigserial PRIMARY KEY,pedido_id uuid NOT NULL REFERENCES cmp_pedidos,destinatario uuid NOT NULL REFERENCES usuarios,texto text NOT NULL,criado_em timestamptz DEFAULT now());
ALTER TABLE fin_documentos_fiscais DROP CONSTRAINT fin_documentos_fiscais_tipo_check,
 ADD CHECK(tipo IN ('nfe','nfse','nfce','recibo','fatura','outro','rpa')),
 ADD COLUMN estado text NOT NULL DEFAULT 'legado' CHECK(estado IN ('legado','pendente','conferido','cancelado','fechado')),
 ADD COLUMN natureza_id uuid REFERENCES categorias,ADD COLUMN municipio text NOT NULL DEFAULT '',ADD COLUMN apresentacao date,
 ADD COLUMN revisao jsonb, ADD COLUMN due date,ADD COLUMN conferido_por uuid REFERENCES usuarios,ADD COLUMN conferido_em timestamptz;
ALTER TABLE fin_documentos_fiscais ALTER COLUMN estado SET DEFAULT 'pendente';
DO $$ DECLARE k text; BEGIN
 SELECT conname INTO k FROM pg_constraint WHERE conrelid='fin_documentos_fiscais'::regclass AND contype='u' AND pg_get_constraintdef(oid) LIKE 'UNIQUE (entidade_id,%';
 IF k IS NOT NULL THEN EXECUTE format('ALTER TABLE fin_documentos_fiscais DROP CONSTRAINT %I',k); END IF;
END $$;
CREATE UNIQUE INDEX fin_identidade_municipal ON fin_documentos_fiscais(entidade_id,fornecedor_id,tipo,numero,serie,municipio);
CREATE TABLE fin_matriz_fiscal(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), entidade_id uuid NOT NULL REFERENCES entidades,regime text NOT NULL, municipio text NOT NULL, natureza_id uuid NOT NULL REFERENCES categorias, beneficiario uuid NOT NULL REFERENCES parceiros,inicio date NOT NULL,fim date NOT NULL CHECK(fim>=inicio),regra text NOT NULL,contador uuid NOT NULL REFERENCES usuarios,criado_em timestamptz NOT NULL DEFAULT now());
CREATE TABLE fin_dossie(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),pedido_id uuid REFERENCES cmp_pedidos, documento_id uuid REFERENCES fin_documentos_fiscais,
 finalidade text NOT NULL, mime text NOT NULL, nome text NOT NULL, hash text NOT NULL, original bytea NOT NULL, extracao jsonb, usuario_id uuid NOT NULL REFERENCES usuarios, criado_em timestamptz DEFAULT now(), CHECK(num_nonnulls(pedido_id,documento_id)=1));
CREATE UNIQUE INDEX fin_original_unico ON fin_dossie(hash) WHERE documento_id IS NOT NULL AND finalidade='original';
CREATE INDEX ON fin_dossie(documento_id);
CREATE INDEX ON fin_dossie(pedido_id);
CREATE TABLE fin_retencoes(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),documento_id uuid NOT NULL REFERENCES fin_documentos_fiscais, dados jsonb NOT NULL,titulo_id uuid UNIQUE REFERENCES fin_titulos,usuario_id uuid NOT NULL REFERENCES usuarios,criado_em timestamptz DEFAULT now());
CREATE TABLE fin_pareceres(id bigserial PRIMARY KEY,documento_id uuid NOT NULL REFERENCES fin_documentos_fiscais,evento text NOT NULL,dados jsonb NOT NULL,usuario_id uuid NOT NULL REFERENCES usuarios,criado_em timestamptz DEFAULT now());
CREATE TABLE fin_provas(baixa_id uuid PRIMARY KEY REFERENCES fin_baixas,arquivo uuid NOT NULL UNIQUE REFERENCES fin_dossie);
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['cmp_politicas','cmp_pedido_historico','fin_matriz_fiscal','fin_dossie','fin_retencoes','fin_pareceres','fin_provas'] LOOP
 EXECUTE format('CREATE TRIGGER preservar BEFORE UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION fin_linhas_imutaveis()',t);
 END LOOP;
END $$;
CREATE TRIGGER preserva_nota BEFORE UPDATE OR DELETE ON fin_documentos_fiscais FOR EACH ROW WHEN(OLD.estado='fechado') EXECUTE FUNCTION fin_linhas_imutaveis();
CREATE FUNCTION cmp_proteger_decisao() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF OLD.status IN ('aguardando_aprovacao','aprovado','enviado') AND
 ROW(OLD.total,OLD.frete,OLD.desconto_geral,OLD.condicao_pagamento,OLD.fornecedor_id,OLD.prazo_entrega,OLD.entidade_id,OLD.natureza) IS DISTINCT FROM
 ROW(NEW.total,NEW.frete,NEW.desconto_geral,NEW.condicao_pagamento,NEW.fornecedor_id,NEW.prazo_entrega,NEW.entidade_id,NEW.natureza)
 THEN RAISE EXCEPTION 'Reabra a decisão antes de alterar a compra'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER cmp_proteger BEFORE UPDATE ON cmp_pedidos FOR EACH ROW EXECUTE FUNCTION cmp_proteger_decisao();
CREATE OR REPLACE FUNCTION fin_integridade_baixa() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE f uuid;
BEGIN
 IF EXISTS(SELECT 1 FROM fin_parcelas pc JOIN fin_titulos t ON t.id=pc.titulo_id JOIN fin_fonte_rateios r ON r.titulo_id=t.id OR r.pedido_id IN (
 SELECT pedido_id FROM cmp_recebimentos WHERE t.origem_tipo='documento_fiscal' AND documento_fiscal_id::text=split_part(t.origem_id,'#',1) AND status='confirmado'
 UNION SELECT pedido_id FROM fin_adiantamentos WHERE titulo_id=t.id) WHERE pc.id=NEW.parcela_id)
 AND (SELECT sum(valor) FROM fin_fonte_baixas WHERE baixa_id=NEW.id) IS DISTINCT FROM NEW.valor THEN RAISE EXCEPTION 'Baixa sem rateio integral'; END IF;
 FOR f IN SELECT DISTINCT r.fonte_id FROM fin_fonte_baixas x JOIN fin_fonte_rateios r ON r.id=x.rateio_id WHERE x.baixa_id=NEW.id ORDER BY 1 LOOP
 IF (SELECT status FROM fin_fontes WHERE id=f FOR UPDATE)<>'ativa' THEN RAISE EXCEPTION 'Fonte encerrada'; END IF;
 PERFORM fin_checar_caixa(f);
 END LOOP;
 RETURN NULL;
END $$;
CREATE OR REPLACE FUNCTION fin_validar_baixa_conta_fonte() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.conta_id IS NOT NULL AND EXISTS(SELECT 1 FROM contas c WHERE c.id=NEW.conta_id AND c.finalidade='fomento')
 AND NOT EXISTS (
 SELECT 1 FROM fin_parcelas p JOIN fin_titulos t ON t.id=p.titulo_id JOIN fin_fonte_rateios r ON r.titulo_id=t.id OR r.pedido_id IN(SELECT rec.pedido_id FROM cmp_recebimentos rec WHERE rec.documento_fiscal_id::text=split_part(t.origem_id,'#',1) AND t.origem_tipo='documento_fiscal' AND rec.status='confirmado' UNION SELECT pedido_id FROM fin_adiantamentos WHERE titulo_id=t.id)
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
  (COALESCE(rec_rateio.titulo_id=rec_baixa.titulo_id,false) OR EXISTS(SELECT 1 FROM fin_adiantamentos a WHERE a.titulo_id=rec_baixa.titulo_id AND a.pedido_id=rec_rateio.pedido_id) OR (rec_rateio.pedido_id IS NOT NULL AND rec_baixa.origem_tipo='documento_fiscal' AND EXISTS(SELECT 1 FROM cmp_recebimentos x WHERE x.pedido_id=rec_rateio.pedido_id AND x.documento_fiscal_id::text=split_part(rec_baixa.origem_id,'#',1) AND x.status='confirmado'))) THEN RAISE EXCEPTION 'Baixa não pertence à origem/conta da fonte'; END IF;
 IF rec_rateio.rubrica_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM fin_rubricas k JOIN fin_baixas b ON b.id=NEW.baixa_id JOIN fin_parcelas pc ON pc.id=b.parcela_id JOIN fin_titulos t ON t.id=pc.titulo_id JOIN fin_fontes f ON f.id=k.fonte_id
 WHERE k.id=rec_rateio.rubrica_id AND b.data_baixa BETWEEN k.inicio AND k.fim AND b.data_baixa BETWEEN f.inicio AND f.fim AND t.entidade_id=f.entidade_id AND t.natureza_id=k.natureza_id AND (k.beneficiario_id IS NULL OR k.beneficiario_id=t.parceiro_id)
 AND (rec_rateio.pedido_id IS NULL AND t.centro_custo_id=k.centro_id OR EXISTS(SELECT 1 FROM cmp_pedidos p JOIN cmp_pedido_itens i ON i.pedido_id=p.id JOIN cmp_pedido_rateios a ON a.pedido_item_id=i.id WHERE p.id=rec_rateio.pedido_id AND p.status IN ('aprovado','enviado') AND (p.fornecedor_id=t.parceiro_id OR EXISTS(SELECT 1 FROM fin_retencoes rt JOIN fin_documentos_fiscais d ON d.id=rt.documento_id WHERE rt.titulo_id=t.id AND d.fornecedor_id=p.fornecedor_id AND rt.dados->>'orgao'=t.parceiro_id::text)) AND a.centro_custo_id=k.centro_id))) THEN RAISE EXCEPTION 'Pagamento incompatível com a rubrica'; END IF;
 SELECT COALESCE(sum(x.valor),0) INTO ja FROM fin_fonte_baixas x JOIN fin_baixas b ON b.id=x.baixa_id WHERE x.rateio_id=rec_rateio.id AND b.estornada_em IS NULL;
 IF ja+NEW.valor>rec_rateio.valor THEN RAISE EXCEPTION 'Baixa excede rateio'; END IF;
 RETURN NEW;
END $$;

-- Garantia adicional para integrações que inserem baixas diretamente no PostgreSQL.
CREATE FUNCTION fin_vinculo_fiscal_baixa() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE t fin_titulos; d fin_documentos_fiscais;
BEGIN
 SELECT f.* INTO t FROM fin_titulos f JOIN fin_parcelas pc ON pc.titulo_id=f.id WHERE pc.id=NEW.parcela_id;
 IF t.origem_tipo<>'documento_fiscal' THEN RETURN NULL; END IF;
 SELECT * INTO d FROM fin_documentos_fiscais WHERE id::text=split_part(t.origem_id,'#',1);
 IF d.estado='legado' AND t.id=d.titulo_id THEN RETURN NULL; END IF;
 IF d.id IS NULL OR d.estado NOT IN ('conferido','fechado') OR d.entidade_id<>t.entidade_id OR t.cancelado_em IS NOT NULL
   OR NOT (coalesce(t.id=d.titulo_id AND d.fornecedor_id=t.parceiro_id AND NEW.forma IN ('pix','transferencia'),false)
       OR EXISTS(SELECT 1 FROM fin_retencoes r WHERE r.titulo_id=t.id AND r.documento_id=d.id AND r.dados->>'orgao'=t.parceiro_id::text))
   OR NOT EXISTS (SELECT 1 FROM fin_provas p JOIN fin_dossie a ON a.id=p.arquivo
                    WHERE p.baixa_id=NEW.id AND a.documento_id=d.id AND a.finalidade='comprovante')
 THEN RAISE EXCEPTION 'Baixa fiscal sem conferência, identificação ou prova compatível'; END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER fin_conferencia_na_baixa AFTER INSERT ON fin_baixas DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION fin_vinculo_fiscal_baixa();

CREATE FUNCTION cmp_bloqueio_itens() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE pc uuid;
BEGIN
 pc:=CASE WHEN TG_OP='DELETE' THEN OLD.pedido_id ELSE NEW.pedido_id END;
 IF EXISTS(SELECT 1 FROM cmp_pedidos WHERE id=pc AND regra IS NOT NULL AND status IN ('aguardando_aprovacao','aprovado','enviado')) THEN
 RAISE EXCEPTION 'Reabra a decisão antes de modificar itens ou propostas'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER cmp_travar_precos BEFORE INSERT OR DELETE OR UPDATE OF quantidade,valor_unitario,desconto,valor_total,pedido_id ON cmp_pedido_itens FOR EACH ROW EXECUTE FUNCTION cmp_bloqueio_itens();
CREATE TRIGGER cmp_travar_cotacoes BEFORE INSERT OR DELETE OR UPDATE ON cmp_cotacoes FOR EACH ROW EXECUTE FUNCTION cmp_bloqueio_itens();
