CREATE TABLE fut_operacao_tarefas (
 jogo uuid NOT NULL REFERENCES fut_jogos ON DELETE CASCADE, chave text NOT NULL,
 situacao text NOT NULL CHECK (situacao IN ('Pendente','Em andamento','Concluída','Dispensada')),
 responsavel text NOT NULL, observacao text NOT NULL, versao int NOT NULL DEFAULT 1,
 atualizado_por uuid NOT NULL REFERENCES usuarios, PRIMARY KEY(jogo,chave)
);
CREATE TABLE fut_escalacoes (
 jogo uuid PRIMARY KEY REFERENCES fut_jogos ON DELETE CASCADE, elenco jsonb NOT NULL,
 liberar_em timestamptz NOT NULL, versao integer NOT NULL DEFAULT 1, publicado_em timestamptz,
 publicado_por uuid REFERENCES usuarios, atualizado_por uuid NOT NULL REFERENCES usuarios
);
CREATE TABLE fut_escalacao_destinos (
 jogo uuid NOT NULL REFERENCES fut_escalacoes ON DELETE CASCADE, versao integer NOT NULL,
 contato text NOT NULL, token uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(), PRIMARY KEY(jogo,versao,contato)
);
CREATE TABLE fut_operacao_viagens (
 jogo uuid PRIMARY KEY REFERENCES fut_jogos ON DELETE CASCADE,
 fornecedor uuid REFERENCES parceiros, motorista text, embarque text, saida timestamp, retorno timestamp,
 itinerario text, hotel uuid REFERENCES parceiros, entrada date, checkout date, quartos text,
 passageiros integer[] NOT NULL, comissao text, delegado text, protocolo text,
 versao int NOT NULL DEFAULT 1, atualizado_por uuid NOT NULL REFERENCES usuarios,
 CHECK(retorno>=saida), CHECK(checkout>=entrada)
);
