-- O cronograma discriminado é opcional. Não presumir rateios de entradas sem previsão documental.
ALTER TABLE fin_desembolsos ADD COLUMN rubrica_id uuid REFERENCES fin_rubricas(id);
CREATE OR REPLACE FUNCTION fin_checar_caixa(f uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
 PERFORM 1 FROM fin_fontes WHERE id=f FOR UPDATE;
 -- Para cada data, déficits das rubricas disputam somente caixa não carimbado.
 -- Um excedente vinculado a outra rubrica jamais é considerado disponível.
 IF EXISTS(
 WITH fatos AS (SELECT dia,rubrica,sum(CASE WHEN tipo IN ('liberacao','rendimento') THEN valor ELSE -valor END) v
 FROM fin_movimento_fonte WHERE fonte_id=f GROUP BY dia,rubrica),
 acumulado AS (SELECT dia,rubrica,sum(v) OVER(PARTITION BY rubrica ORDER BY dia) saldo FROM fatos),
 variacao AS (SELECT dia,rubrica,least(saldo,0)-least(coalesce(lag(saldo) OVER(PARTITION BY rubrica ORDER BY dia),0),0) delta,
 saldo-coalesce(lag(saldo) OVER(PARTITION BY rubrica ORDER BY dia),0) livre FROM acumulado),
 liquido AS (SELECT sum(CASE WHEN rubrica IS NULL THEN livre ELSE delta END) OVER(ORDER BY dia) saldo FROM variacao)
 SELECT 1 FROM liquido WHERE saldo<0
 ) THEN RAISE EXCEPTION 'Caixa insuficiente ou reservado para outra rubrica'; END IF;
END $$;
-- Registros que sustentam decisões devem manter as versões usadas.
CREATE TRIGGER forn_preserva_decisao BEFORE UPDATE OR DELETE ON forn_decisoes FOR EACH ROW EXECUTE FUNCTION fin_linhas_imutaveis();
CREATE TRIGGER forn_preserva_consulta BEFORE UPDATE OR DELETE ON forn_conferencias FOR EACH ROW EXECUTE FUNCTION fin_linhas_imutaveis();
CREATE TRIGGER forn_preserva_regra BEFORE UPDATE OR DELETE ON forn_regras FOR EACH ROW EXECUTE FUNCTION fin_linhas_imutaveis();
