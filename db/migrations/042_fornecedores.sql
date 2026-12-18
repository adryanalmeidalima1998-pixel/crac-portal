-- A fila externa não tem FK para contas de login e não escreve no cadastro mestre.
CREATE TABLE forn_protocolos (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), segredo_hash text NOT NULL UNIQUE,
 entidade_id uuid NOT NULL REFERENCES entidades(id), documento text NOT NULL,
 nome text NOT NULL, fantasia text, email text NOT NULL, telefone text NOT NULL,
 cidade text NOT NULL, perfil jsonb NOT NULL, aviso text NOT NULL,
 criado_em timestamptz NOT NULL DEFAULT now(), contato_em timestamptz, contato_por uuid REFERENCES usuarios(id),
 contato_ref text, parceiro_id uuid REFERENCES parceiros(id),
 estado text NOT NULL DEFAULT 'recebido' CHECK(estado IN ('recebido','analise','pendencia','habilitado','suspenso','inativo','expirado')),
 validade date, atualizado_em timestamptz NOT NULL DEFAULT now(), rascunho text,
 banco bytea, banco_hash text, banco_validado_por uuid REFERENCES usuarios(id), banco_em timestamptz, banco_ref text,
 CHECK(banco_em IS NULL OR (banco IS NOT NULL AND banco_validado_por IS NOT NULL AND banco_ref IS NOT NULL AND contato_em IS NOT NULL)),
 CHECK(estado<>'habilitado' OR (parceiro_id IS NOT NULL AND contato_em IS NOT NULL AND validade IS NOT NULL))
);
CREATE INDEX forn_por_documento ON forn_protocolos(documento);
CREATE INDEX forn_por_parceiro ON forn_protocolos(entidade_id,parceiro_id,atualizado_em DESC);
CREATE TABLE forn_limites (chave text PRIMARY KEY, janela timestamptz NOT NULL, tentativas integer NOT NULL);
CREATE TABLE forn_arquivos (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), protocolo_id uuid NOT NULL REFERENCES forn_protocolos(id),
 conteudo bytea NOT NULL, mime text NOT NULL, hash text NOT NULL, criado_em timestamptz NOT NULL DEFAULT now(),
 autor uuid REFERENCES usuarios(id), UNIQUE(protocolo_id,hash), UNIQUE(id,protocolo_id)
);
CREATE TABLE forn_decisoes (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, protocolo_id uuid NOT NULL REFERENCES forn_protocolos(id),
 estado text NOT NULL, criterio text NOT NULL, referencia text NOT NULL, autor uuid NOT NULL REFERENCES usuarios(id),
 criado_em timestamptz NOT NULL DEFAULT now(), validade date
);
CREATE TABLE forn_regras (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, entidade_id uuid NOT NULL REFERENCES entidades(id),
 fonte_id uuid REFERENCES fin_fontes(id), contrato text NOT NULL CHECK(contrato IN ('todos','servico','material','direto')),
 etapa text NOT NULL CHECK(etapa IN ('cotacao','escolha','autorizacao','pagamento')),
 requisitos text[] NOT NULL, inicio date NOT NULL, fim date NOT NULL CHECK(fim>=inicio),
 ato text NOT NULL, autor uuid NOT NULL REFERENCES usuarios(id), criada_em timestamptz DEFAULT now()
);
CREATE INDEX forn_regras_escopo ON forn_regras(entidade_id,etapa,inicio,fim);
CREATE TABLE forn_conferencias (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, protocolo_id uuid NOT NULL REFERENCES forn_protocolos(id),
 item text NOT NULL, resultado text NOT NULL, escopo text NOT NULL, fonte text NOT NULL, referencia text NOT NULL,
 consultado date NOT NULL, validade date, arquivo_id uuid, autor uuid NOT NULL REFERENCES usuarios(id),
 criado_em timestamptz NOT NULL DEFAULT now(), CHECK(validade IS NULL OR validade>=consultado),
 FOREIGN KEY(arquivo_id,protocolo_id) REFERENCES forn_arquivos(id,protocolo_id)
);
CREATE INDEX forn_historico ON forn_conferencias(protocolo_id,item,id DESC);
CREATE FUNCTION forn_preservar_banco() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF OLD.banco IS NOT NULL AND (OLD.banco IS DISTINCT FROM NEW.banco OR OLD.banco_hash IS DISTINCT FROM NEW.banco_hash OR OLD.documento IS DISTINCT FROM NEW.documento)
 THEN RAISE EXCEPTION 'Alteração bancária exige outro protocolo e revalidação de titularidade'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER forn_banco BEFORE UPDATE ON forn_protocolos FOR EACH ROW EXECUTE FUNCTION forn_preservar_banco();
