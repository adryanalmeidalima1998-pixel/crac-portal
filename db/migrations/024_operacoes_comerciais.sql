CREATE TABLE com_planos (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), entidade uuid NOT NULL REFERENCES entidades,nome text NOT NULL, meses integer NOT NULL CHECK(meses BETWEEN 1 AND 120), preco numeric(12,2) NOT NULL CHECK(preco>0));
CREATE TABLE com_setores (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), evento uuid NOT NULL REFERENCES com_eventos,nome text NOT NULL, capacidade integer NOT NULL CHECK(capacidade>0),preco numeric(12,2) NOT NULL CHECK(preco>0), UNIQUE(evento,nome));
CREATE TABLE com_produtos (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), entidade uuid NOT NULL REFERENCES entidades,item uuid NOT NULL REFERENCES est_itens,local uuid NOT NULL REFERENCES est_locais,preco numeric(12,2) NOT NULL CHECK(preco>0),licenciado boolean NOT NULL DEFAULT false, UNIQUE(entidade,item,local));
CREATE TABLE com_vendas (
 id uuid PRIMARY KEY, entidade uuid NOT NULL REFERENCES entidades, parceiro uuid NOT NULL REFERENCES parceiros,
 plano uuid REFERENCES com_planos, setor uuid REFERENCES com_setores, produto uuid REFERENCES com_produtos,
 quantidade integer NOT NULL CHECK(quantidade>0), total numeric(14,2) NOT NULL CHECK(total>=0), cortesia boolean NOT NULL,
 inicio date, fim date, fonte text NOT NULL, referencia text, titulo uuid UNIQUE REFERENCES fin_titulos,
 movimento uuid UNIQUE REFERENCES est_movimentos,cancelada_em timestamptz,motivo text, criado_por uuid NOT NULL REFERENCES usuarios,
 criado_em timestamptz NOT NULL DEFAULT now(), CHECK(num_nonnulls(plano,setor,produto)=1)
);
CREATE UNIQUE INDEX com_vendas_externa ON com_vendas(entidade,fonte,referencia) WHERE referencia IS NOT NULL;
ALTER TABLE fin_titulos DROP CONSTRAINT fin_titulos_origem_tipo_check;
ALTER TABLE fin_titulos ADD CONSTRAINT fin_titulos_origem_tipo_check CHECK(origem_tipo IN ('manual','folha','contrato','pedido_compra','patrocinio','importacao','documento_fiscal','socio','bilheteria','loja'));
ALTER TABLE est_movimentos DROP CONSTRAINT est_movimentos_origem_tipo_check;
ALTER TABLE est_movimentos ADD CONSTRAINT est_movimentos_origem_tipo_check CHECK(origem_tipo IN ('saldo_inicial','inventario','entrega_requisicao','recebimento_compra','avulso','doacao','devolucao','baixa','estorno','transferencia','kit','loja'));
