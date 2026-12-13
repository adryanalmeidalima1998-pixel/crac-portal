-- Contas institucionais da comissão podem ter vínculo de equipe sem atribuir função profissional fictícia.
-- Preserva todos os vínculos existentes e amplia apenas o cadastro de função.
ALTER TABLE fut_comissao DROP CONSTRAINT IF EXISTS fut_comissao_funcao_check;
ALTER TABLE fut_comissao ADD CONSTRAINT fut_comissao_funcao_check CHECK (funcao IN ('treinador','auxiliar','preparador','goleiros','analista','coordenador','comissao'));
