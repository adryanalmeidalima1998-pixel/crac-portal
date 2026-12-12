-- Governança 2027: decisões formais são imutáveis, independentes de anotações legadas.
ALTER TABLE pendencias_configuracao ADD COLUMN IF NOT EXISTS responsavel text NOT NULL DEFAULT 'Presidência / Administração';
ALTER TABLE pendencias_configuracao ADD COLUMN IF NOT EXISTS impacto text NOT NULL DEFAULT 'Conferir configuração antes de operar o processo.';
ALTER TABLE pendencias_configuracao ADD COLUMN IF NOT EXISTS prazo date;
ALTER TABLE pendencias_configuracao ADD COLUMN IF NOT EXISTS formal boolean NOT NULL DEFAULT false;
CREATE TABLE IF NOT EXISTS cfg_decisoes_versoes (
  chave text NOT NULL REFERENCES pendencias_configuracao(chave),
  versao integer NOT NULL CHECK (versao > 0),
  status text NOT NULL CHECK(status IN ('pendente','aprovada')),
  decisao text NOT NULL CHECK(length(decisao) BETWEEN 5 AND 2000),
  evidencia text NOT NULL CHECK(length(evidencia) BETWEEN 5 AND 1000),
  vigencia_inicio date,
  vigencia_fim date,
  prazo date,
  registrado_por uuid NOT NULL REFERENCES usuarios(id),
  criado_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(chave, versao),
  CHECK(status <> 'aprovada' OR vigencia_inicio IS NOT NULL),
  CHECK(vigencia_fim IS NULL OR vigencia_inicio IS NOT NULL AND vigencia_fim >= vigencia_inicio)
);
-- Os responsáveis abaixo são funções, não pessoas/designações presumidas. Nenhuma decisão é aprovada aqui.
INSERT INTO pendencias_configuracao(chave,titulo,descricao,area,responsavel,impacto,formal) VALUES
('integracao_financeira','Sistema financeiro oficial e início de uso','Confirmar fonte oficial, integração ou substituição, competência inicial e aprovação do corte. O flag financeiro permanece independente.','financeiro','Presidência / Contabilidade / Financeiro','Bloqueia gravação de títulos e baixas em produção.',true),
('planilha_atual','Corte e saneamento da planilha','Definir última competência da planilha e importação/reconciliação sem sobrescrever 2026.','financeiro','Financeiro / Contabilidade','Bloqueia migração de saldos sem conferência.',true),
('orcamento_inicial','Orçamento aprovado 2027','Enviar orçamento aprovado e vigências; não reutilizar orçamento histórico.','financeiro','Presidência / Financeiro','Bloqueia limites orçamentários definitivos.',true),
('temporada_competencia','Exercício civil e calendário esportivo','Confirmar início/fim da temporada esportiva separadamente da competência civil.','configuracoes','Presidência / Contabilidade / Futebol','Afeta filtros, exercícios e planejamento.',true),
('cnpj_clube','Titularidade das três entidades','Conferir Associação, SAF e Store no documento bancário e definir quem contrata, compra e recebe cada recurso.','configuracoes','Presidência / Jurídico / Contabilidade','Bloqueia ativação de entidades não conferidas.',true),
('entidade_crac_propriedades','Natureza da CRAC Propriedades','Confirmar se é departamento ou pessoa jurídica independente. Não inventar CNPJ.','configuracoes','Presidência / Jurídico','Bloqueia criação de CNPJ/operacões em nome de Propriedades.',true),
('fonte_bancaria','Contas e titularidade bancária','Conferir contas, titular, saldos iniciais, Store incompleta, fontes autorizadas e canal bancário.','financeiro','Financeiro / Contabilidade','Bloqueia confirmação de contas não verificadas.',true),
('fontes_fomento','Fontes e instrumentos de parceria','Enviar termos, planos, metas, rubricas, desembolso, conta específica e contrapartidas aprovadas.','financeiro','Presidência / Jurídico / Financeiro','Bloqueia classificação de recursos vinculados sem instrumento.',true),
('regras_compras','Política de cotações e exceções','Definir mínimo e exceções escritas, pedido direto e valores conforme fonte.','compras','Presidência / Tesouraria / Jurídico','Bloqueia política definitiva de compra.',true),
('prazo_ddl','Condições DDL','Definir 15 ou 20 dias, evento inicial, dias úteis/corridos e exceções.','compras','Financeiro / Presidência','Bloqueia cálculo de vencimento automático definitivo.',true),
('alcadas_compras','Alçadas e tesoureiro designado','Formalizar funções, valores, entidade, substituição e segregação.','compras','Presidência','Bloqueia novas alçadas automáticas.',true),
('fornecedor_integridade','Regularidade e cadastro fornecedor','Definir matriz documental, certidões, exceções e plataforma referida na reunião.','compras','Jurídico / Compliance','Bloqueia habilitação definitiva e seleção automatizada.',true),
('reembolso','Reembolso e urgência','Validar hipóteses, dupla autorização, prazo de 10 dias, fonte e comprovação.','financeiro','Presidência / Jurídico / Financeiro','Bloqueia autorização automática de reembolsos.',true),
('retencoes_fiscais','Retenções e guias','Contabilidade deve validar incidências, regras por regime/município/competência.','financeiro','Contabilidade','Bloqueia cálculo tributário automático.',true),
('politica_folha','Composição remuneratória e folha','Validar rubricas, encargos, TEF, FGTS, direito de imagem, prazos e ficha admissional.','financeiro','Contabilidade / Jurídico','Bloqueia fórmulas definitivas e fechamento automático.',true),
('modelos_contrato','Modelos e minutas oficiais','Revisar quatro minutas e recibos/papel timbrado por entidade e vigência.','juridico','Jurídico','Bloqueia emissão contratual final não homologada.',true),
('assinatura_eletronica','Assinatura eletrônica e evidências','Definir provedor, custos, método, signatários e ordem. Aprovação não é assinatura.','juridico','Jurídico / Presidência / TI','Bloqueia integração de assinatura externa.',true),
('politica_custo_estoque','Método de custo do estoque','Validar custo médio ou política adotada e exceções.','estoque','Contabilidade / Almoxarifado','Bloqueia alteração automática de política de custo.',true),
('politica_patrimonio','Política contábil patrimonial','Definir classificação, método, vida útil, residual, valor de mercado e seguros.','patrimonio','Contabilidade / Patrimônio','Bloqueia depreciação/reavaliação automática.',true),
('acesso_executivo','Acesso do executivo de futebol','Definir valores propostos, contratados e agregados que Guilherme pode ver/lançar, escopo clínico e operação.','configuracoes','Presidência / Jurídico','Bloqueia ampliação de permissões sem autorização.',true),
('orcamento_elenco','Limites de contratação do elenco','Definir envelope por competição, posição, fontes, alertas e regra de reserva.','futebol','Presidência / Executivo','Bloqueia trava definitiva de orçamento esportivo.',true),
('emissao_fiscal','Emissão fiscal e integração','Confirmar contador/emissor, layouts, canais autorizados e documentos.','financeiro','Contabilidade / Financeiro','Bloqueia emissão fiscal externa automática.',true),
('fonte_base_radar','Fonte do acervo Base Radar','Autorizar acesso somente leitura ao acervo compartilhável; isolar dados Royal.','scouting','Titular do acervo / TI','Bloqueia conexão do acervo externo.',true),
('integracoes_externas','Integrações externas','Confirmar bancos, certidões, NFS-e, logística, federação, Ingresso S.A., Store, redes e respectivos acessos.','configuracoes','Presidência / TI / responsáveis','Bloqueia cada integração não autorizada.',true),
('politica_dados','LGPD, dispositivos e acesso clínico','Definir finalidade, guarda, dados públicos, dispositivos, responsabilidades e escopo de saúde.','configuracoes','Jurídico / DM / TI / Presidência','Bloqueia ampliação de tratamento e exportações.',true),
('permuta','Permutas e receitas comerciais','Validar documentação fiscal, contabilização e compensações; preservar caixa separado.','comercial','Contabilidade / Jurídico','Bloqueia compensação automática.',true),
('media_kit','Media Kit e aprovação editorial','Enviar catálogo, pacotes e direitos de uso; validar fluxo de aprovação editorial.','comercial','Comercial / Marketing / Presidência','Bloqueia propostas definitivas e publicação externa.',true),
('ficha_admissional','Ficha admissional e desligamento','Enviar modelo da contabilidade e política de entrega/devolução de bens.','rh','RH / Contabilidade / Jurídico','Bloqueia homologação da admissão.',true),
('suporte_interno','Canal de sugestões e notificações','Validar triagem, responsável, prazo e canais autorizados.','configuracoes','Presidência / TI','Bloqueia envio externo automático.',true),
('produto_licenca','Parceria futura de produto','Definir propriedade intelectual, marca, custos e licença separadamente da operação do clube.','configuracoes','Presidência / Jurídico / TI','Não bloqueia operação interna.',true)
ON CONFLICT(chave) DO UPDATE SET responsavel=EXCLUDED.responsavel, impacto=EXCLUDED.impacto, formal=true;
