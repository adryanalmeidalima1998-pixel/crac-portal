-- Perfis por área: executivo de futebol e administrativo.
ALTER TABLE usuarios DROP CONSTRAINT IF EXISTS usuarios_perfil_check;
ALTER TABLE usuarios ADD CONSTRAINT usuarios_perfil_check
  CHECK (perfil IN ('admin', 'presidencia', 'financeiro', 'executivo', 'saude', 'comissao', 'administrativo'));
