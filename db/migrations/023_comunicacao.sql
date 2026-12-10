CREATE TABLE com_eventos (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), entidade uuid NOT NULL REFERENCES entidades, nome text NOT NULL, dia date NOT NULL
);
CREATE TABLE com_pautas (
 entidade uuid NOT NULL REFERENCES entidades,
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), titulo text NOT NULL, canal text NOT NULL, responsavel uuid NOT NULL REFERENCES usuarios,
 dia date NOT NULL, jogo uuid REFERENCES fut_jogos, evento uuid REFERENCES com_eventos,
 contrapartida uuid REFERENCES com_contrapartidas, anexo text, evidencia text, publicado_em date,
 fase text NOT NULL DEFAULT 'pauta' CHECK(fase IN ('pauta','produção','revisão','programação','publicação')),
 aprovado_por uuid REFERENCES usuarios
);
