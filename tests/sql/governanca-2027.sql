-- Executar somente em ramo de homologação, dados inteiramente sintéticos.
DO $$
DECLARE u uuid; a uuid; b uuid; ca uuid; cb uuid; fa uuid; fb uuid; ra uuid; rb uuid; r2 uuid; cc uuid; cc2 uuid; nd uuid; nr uuid; par uuid;
 p uuid; pi uuid; doc uuid; t uuid; tp uuid; lt uuid; br uuid; rateio uuid; rec_t uuid; rec_p uuid; rec_r uuid; rec_b uuid; rec_l uuid;
 ret_t uuid; ret_p uuid; ret_r uuid; ret_b uuid; ret_l uuid; ext uuid; suf text:=substr(gen_random_uuid()::text,1,8); s numeric; saldo numeric; comp numeric;
BEGIN
 INSERT INTO usuarios(email,nome,senha_hash,perfil,trocar_senha) VALUES ('gov-sintetico-'||suf||'@test.invalid','Teste sintético','nao-login','admin',true) RETURNING id INTO u;
 INSERT INTO entidades(nome,nome_curto,tipo,natureza_juridica,ativa) VALUES ('Teste A '||suf,'T-A-'||suf,'outra','associacao',true) RETURNING id INTO a;
 INSERT INTO entidades(nome,nome_curto,tipo,natureza_juridica,ativa) VALUES ('Teste B '||suf,'T-B-'||suf,'outra','saf',true) RETURNING id INTO b;
 INSERT INTO contas(nome,entidade_id,codigo_banco,agencia,numero_conta,finalidade,ativo,saldo_validado,data_saldo_inicial,verificada_em) VALUES ('Sintetica A '||suf,a,'000','0001','0001','fomento',true,true,'2027-01-01',now()) RETURNING id INTO ca;
 INSERT INTO contas(nome,entidade_id,codigo_banco,agencia,numero_conta,finalidade,ativo,saldo_validado,data_saldo_inicial,verificada_em) VALUES ('Sintetica B '||suf,b,'000','0001','0001','fomento',true,true,'2027-01-01',now()) RETURNING id INTO cb;
 INSERT INTO centros_custo(nome,entidade_id) VALUES ('Centro A '||suf,a) RETURNING id INTO cc;
 INSERT INTO centros_custo(nome,entidade_id) VALUES ('Centro B '||suf,b) RETURNING id INTO cc2;
 INSERT INTO categorias(nome,tipo) VALUES ('Despesa teste '||suf,'despesa') RETURNING id INTO nd;
 INSERT INTO categorias(nome,tipo) VALUES ('Receita teste '||suf,'receita') RETURNING id INTO nr;
 INSERT INTO parceiros(nome,tipo_pessoa,papeis) VALUES ('Parceiro teste '||suf,'PJ','{fornecedor,cliente}') RETURNING id INTO par;
 UPDATE cmp_parametros SET natureza_padrao_id=nd WHERE id;
 INSERT INTO fin_fontes(entidade_id,nome,tipo,inicio,fim,restricoes,conta_id,status,evidencia,criado_por,aprovado_por,aprovado_em) VALUES (a,'Fonte A '||suf,'fomento','2027-01-01','2027-12-31','Sintético',ca,'ativa','Ato sintético',u,u,now()) RETURNING id INTO fa;
 INSERT INTO fin_fontes(entidade_id,nome,tipo,inicio,fim,restricoes,conta_id,status,evidencia,criado_por,aprovado_por,aprovado_em) VALUES (b,'Fonte B '||suf,'fomento','2027-01-01','2027-12-31','Sintético',cb,'ativa','Ato sintético',u,u,now()) RETURNING id INTO fb;
 INSERT INTO fin_instrumentos(fonte_id,numero,orgao,fundamento,objeto,plano_trabalho,metas,beneficiarios,contrapartidas,valor_aprovado,responsavel,documento_ref) VALUES
 (fa,'TA-'||suf,'Órgão teste','Fundamento teste','Base','Plano A','Metas A','Base','Contrapartida A',1000,'Teste','Documento teste'),
 (fb,'TB-'||suf,'Órgão teste','Fundamento teste','Profissional','Plano B','Metas B','Profissional','Contrapartida B',500,'Teste','Documento teste');
 INSERT INTO fin_rubricas(fonte_id,nome,centro_id,natureza_id,inicio,fim,tipos,valor_original,evidencia) VALUES (fa,'Base A',cc,nd,'2027-01-01','2027-12-31','{pedido,titulo}',700,'Plano A') RETURNING id INTO ra;
 INSERT INTO fin_rubricas(fonte_id,nome,centro_id,natureza_id,inicio,fim,tipos,valor_original,evidencia) VALUES (fa,'Base reserva',cc,nd,'2027-01-01','2027-12-31','{pedido,titulo}',300,'Plano A') RETURNING id INTO r2;
 INSERT INTO fin_rubricas(fonte_id,nome,centro_id,natureza_id,inicio,fim,tipos,valor_original,evidencia) VALUES (fb,'Profissional',cc2,nd,'2027-01-01','2027-12-31','{pedido,titulo}',500,'Plano B') RETURNING id INTO rb;
 -- Recebimento da primeira parcela do recurso, pelo título e caixa canônicos.
 INSERT INTO fin_titulos(numero,tipo,entidade_id,parceiro_id,natureza_id,centro_custo_id,descricao,competencia,valor_total,chave_envio) VALUES ('TEST-CR-'||suf,'receber',a,par,nr,cc,'Liberação teste','2027-01-01',700,gen_random_uuid()) RETURNING id INTO rec_t;
 INSERT INTO fin_parcelas(titulo_id,numero,vencimento,valor) VALUES(rec_t,1,'2027-01-02',700) RETURNING id INTO rec_p;
 INSERT INTO fin_fonte_rateios(fonte_id,titulo_id,tipo,valor,evidencia,criado_por) VALUES(fa,rec_t,'liberacao',700,'Cronograma teste',u) RETURNING id INTO rec_r;
 INSERT INTO lancamentos(tipo,descricao,competencia,pagamento,valor,situacao,origem,conta_id,entidade_id) VALUES('receita','Liberação teste','2027-01-01','2027-01-02',700,'realizado','baixa_titulo',ca,a) RETURNING id INTO rec_l;
 INSERT INTO fin_baixas(parcela_id,data_baixa,valor,conta_id,lancamento_id,chave_envio) VALUES(rec_p,'2027-01-02',700,ca,rec_l,gen_random_uuid()) RETURNING id INTO rec_b;
 INSERT INTO fin_fonte_baixas VALUES(rec_b,rec_r,700);
 -- Pedido de 500, recebimento de 200, pagamento parcial de 100.
 INSERT INTO cmp_pedidos(numero,entidade_id,fornecedor_id,origem,status,condicao_pagamento,total,subtotal,data_pedido,criado_por,chave_envio) VALUES ('TEST-PC-'||suf,a,par,'direto','rascunho','20 DDL',500,500,'2027-02-01',u,gen_random_uuid()) RETURNING id INTO p;
 INSERT INTO cmp_pedido_itens(pedido_id,ordem,descricao,unidade,quantidade,valor_unitario,valor_bruto,valor_liquido,valor_total) VALUES(p,1,'Serviço teste','un',5,100,500,500,500) RETURNING id INTO pi;
 INSERT INTO cmp_pedido_rateios(pedido_item_id,centro_custo_id,percentual,valor) VALUES(pi,cc,100,500);
 BEGIN
  INSERT INTO fin_fonte_rateios(fonte_id,rubrica_id,pedido_id,tipo,valor,evidencia,criado_por) VALUES(fb,rb,p,'despesa',500,'Tentativa inválida',u);
  RAISE EXCEPTION 'TESTE FALHOU: fonte de outra entidade';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE 'Origem incompatível%' THEN RAISE; END IF; END;
 INSERT INTO fin_fonte_rateios(fonte_id,rubrica_id,pedido_id,tipo,valor,evidencia,criado_por) VALUES(fa,ra,p,'despesa',500,'Plano teste',u) RETURNING id INTO rateio;
 UPDATE cmp_pedidos SET status='aprovado',status_recebimento='parcial' WHERE id=p;
 INSERT INTO fin_documentos_fiscais(entidade_id,fornecedor_id,tipo,numero,data_emissao,valor_total,titulo_situacao) VALUES(a,par,'recibo',upper('T-'||suf),'2027-02-02',200,'pendente') RETURNING id INTO doc;
 INSERT INTO fin_titulos(numero,tipo,entidade_id,parceiro_id,natureza_id,centro_custo_id,descricao,competencia,valor_total,origem_tipo,origem_id,chave_envio) VALUES('TEST-CP-'||suf,'pagar',a,par,nd,cc,'Nota parcial teste','2027-02-01',200,'documento_fiscal',doc::text,gen_random_uuid()) RETURNING id INTO t;
 INSERT INTO fin_parcelas(titulo_id,numero,vencimento,valor) VALUES(t,1,'2027-02-20',200) RETURNING id INTO tp;
 UPDATE fin_documentos_fiscais SET titulo_id=t,titulo_situacao='gerado',estado='conferido',conferido_por=u,conferido_em=now(),revisao='{}' WHERE id=doc;
 INSERT INTO cmp_recebimentos(numero,pedido_id,documento_fiscal_id,tipo,data_recebimento,chave_envio,criado_por) VALUES('TEST-RE-'||suf,p,doc,'servico','2027-02-03',gen_random_uuid(),u);
 BEGIN
  INSERT INTO fin_baixas(parcela_id,data_baixa,valor,conta_id,chave_envio) VALUES(tp,'2027-02-04',100,cb,gen_random_uuid());
  RAISE EXCEPTION 'TESTE FALHOU: conta de outra fonte';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE 'Conta de fomento exige%' THEN RAISE; END IF; END;
 INSERT INTO lancamentos(tipo,descricao,competencia,pagamento,valor,situacao,origem,conta_id,entidade_id) VALUES('despesa','Pagamento parcial teste','2027-02-01','2027-02-04',100,'realizado','baixa_titulo',ca,a) RETURNING id INTO lt;
 INSERT INTO fin_baixas(forma,parcela_id,data_baixa,valor,conta_id,lancamento_id,chave_envio) VALUES('pix',tp,'2027-02-04',100,ca,lt,gen_random_uuid()) RETURNING id INTO br;
 WITH prova AS (INSERT INTO fin_dossie(documento_id,finalidade,mime,nome,hash,original,usuario_id)
 VALUES(doc,'comprovante','application/pdf','teste.pdf',suf,'x',u) RETURNING id)
 INSERT INTO fin_provas SELECT br,id FROM prova;
 INSERT INTO fin_fonte_baixas VALUES(br,rateio,100);
 SELECT (500-200)+(200-100) INTO comp;
 IF comp<>400 OR 500-(SELECT sum(valor) FROM fin_fonte_baixas WHERE rateio_id=rateio)<>comp THEN RAISE EXCEPTION 'Compromisso não fecha'; END IF;
 UPDATE fin_baixas SET estornada_em=now(),motivo_estorno='Estorno teste' WHERE id=br;
 UPDATE lancamentos SET situacao='cancelado' WHERE id=lt;
 UPDATE fin_fontes SET autoridade='admin', autorizacao_ref='Ato de teste' WHERE id=fa;
 -- Remanejamento aprovado sem duplicar orçamento.
 INSERT INTO fin_rubrica_aditivos(fonte_id,rubrica_de,rubrica_para,valor,vigencia,motivo,evidencia,aprovado_por,chave) VALUES(fa,r2,ra,50,'2027-02-01','Remanejamento teste','Ato teste',u,gen_random_uuid());
 -- Restituição parcial de 100 pelo mesmo fluxo, não despesa de rubrica.
 INSERT INTO fin_titulos(numero,tipo,entidade_id,parceiro_id,natureza_id,centro_custo_id,descricao,competencia,valor_total,chave_envio) VALUES('TEST-RET-'||suf,'pagar',a,par,nd,cc,'Restituição teste','2027-03-01',100,gen_random_uuid()) RETURNING id INTO ret_t;
 INSERT INTO fin_parcelas(titulo_id,numero,vencimento,valor) VALUES(ret_t,1,'2027-03-02',100) RETURNING id INTO ret_p;
 INSERT INTO fin_fonte_rateios(fonte_id,titulo_id,tipo,valor,evidencia,criado_por) VALUES(fa,ret_t,'restituicao',100,'Devolução teste',u) RETURNING id INTO ret_r;
 INSERT INTO lancamentos(tipo,descricao,competencia,pagamento,valor,situacao,origem,conta_id,entidade_id) VALUES('despesa','Restituição teste','2027-03-01','2027-03-02',100,'realizado','baixa_titulo',ca,a) RETURNING id INTO ret_l;
 INSERT INTO fin_baixas(parcela_id,data_baixa,valor,conta_id,lancamento_id,chave_envio) VALUES(ret_p,'2027-03-02',100,ca,ret_l,gen_random_uuid()) RETURNING id INTO ret_b;
 INSERT INTO fin_fonte_baixas VALUES(ret_b,ret_r,100);
 INSERT INTO fin_extratos(conta_id,arquivo_hash,formato,linhas) VALUES(ca,repeat('a',64),'csv',2) RETURNING id INTO ext;
 INSERT INTO fin_extrato_linhas(extrato_id,conta_id,data,valor,descricao,identificador,situacao,lancamento_id) VALUES
 (ext,ca,'2027-01-02',700,'Crédito teste','in-'||suf,'conciliado',rec_l),
 (ext,ca,'2027-03-02',-100,'Débito teste','out-'||suf,'conciliado',ret_l);
 SELECT sum(CASE WHEN r.tipo IN ('liberacao','rendimento') THEN x.valor ELSE -x.valor END) INTO saldo FROM fin_fonte_baixas x JOIN fin_fonte_rateios r ON r.id=x.rateio_id JOIN fin_baixas z ON z.id=x.baixa_id WHERE r.fonte_id=fa AND z.estornada_em IS NULL;
 SELECT sum(CASE WHEN tipo='receita' THEN valor ELSE -valor END) INTO s FROM lancamentos WHERE conta_id=ca AND situacao='realizado';
 IF saldo<>600 OR s<>saldo OR (SELECT sum(valor) FROM fin_extrato_linhas WHERE conta_id=ca)<>saldo THEN RAISE EXCEPTION 'Saldo/caixa/extrato não conciliam'; END IF;
 IF (SELECT sum(valor_original) FROM fin_rubricas WHERE fonte_id=fa)<>1000 THEN RAISE EXCEPTION 'Orçamento original alterado'; END IF;
END $$;
