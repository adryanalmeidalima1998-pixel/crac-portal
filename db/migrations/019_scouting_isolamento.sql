-- Etapa 11: isolamento dos registros privados do Scouting no banco do CRAC.
-- O banco é só do CRAC (cópia própria da base de mercado; sem ligação com o banco da Royal). As tabelas
-- herdadas do código multi-cliente guardam tenant_id; estas travas garantem que só o identificador do CRAC
-- (src/scouting/context.ts, CLUBE_ID) existe nos registros privados: listas, Times Shadow, carteira,
-- pareceres, relatórios e observações. Ligas e rodadas de ML podem ser do CRAC ou compartilhadas (sem dono).
-- Nenhuma linha muda: as travas entram validadas contra o que já existe.

DO $$
DECLARE clube constant uuid := '273d0522-b326-4ba1-97ea-1a8083b57515';
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'scout_watch_so_crac') THEN
    EXECUTE format('ALTER TABLE scout_watch ADD CONSTRAINT scout_watch_so_crac CHECK (tenant_id = %L::uuid)', clube);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'scout_reports_so_crac') THEN
    EXECUTE format('ALTER TABLE scout_reports ADD CONSTRAINT scout_reports_so_crac CHECK (tenant_id = %L::uuid)', clube);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'scout_collections_so_crac') THEN
    EXECUTE format('ALTER TABLE scout_collections ADD CONSTRAINT scout_collections_so_crac CHECK (tenant_id = %L::uuid)', clube);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'scout_collection_players_so_crac') THEN
    EXECUTE format('ALTER TABLE scout_collection_players ADD CONSTRAINT scout_collection_players_so_crac CHECK (tenant_id = %L::uuid)', clube);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'cig_records_so_crac') THEN
    EXECUTE format('ALTER TABLE cig_records ADD CONSTRAINT cig_records_so_crac CHECK (tenant_id = %L::uuid)', clube);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'cig_assets_so_crac') THEN
    EXECUTE format('ALTER TABLE cig_assets ADD CONSTRAINT cig_assets_so_crac CHECK (tenant_id = %L::uuid)', clube);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'scout_leagues_crac_ou_compartilhada') THEN
    EXECUTE format('ALTER TABLE scout_leagues ADD CONSTRAINT scout_leagues_crac_ou_compartilhada CHECK (tenant_id IS NULL OR tenant_id = %L::uuid)', clube);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'scout_ml_runs_crac_ou_compartilhada') THEN
    EXECUTE format('ALTER TABLE scout_ml_runs ADD CONSTRAINT scout_ml_runs_crac_ou_compartilhada CHECK (tenant_id IS NULL OR tenant_id = %L::uuid)', clube);
  END IF;
END $$;

INSERT INTO pendencias_configuracao (chave, titulo, descricao, area) VALUES
  ('fonte_base_radar', 'Autorizar a fonte do acervo do Base Radar',
   'O acervo do Base Radar (súmulas de federações: atletas, partidas, clubes, alertas e trajetórias) vem de um banco externo. O CRAC ainda não tem uma fonte autorizada configurada (BASE_RADAR_DATABASE_URL); até lá as telas do acervo mostram "O acervo aguarda conexão", e a watchlist e o funil de observação do CRAC funcionam normalmente.', 'configuracoes')
ON CONFLICT (chave) DO NOTHING;
