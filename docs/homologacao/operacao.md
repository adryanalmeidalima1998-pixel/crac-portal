# Manual de homologação do CRAC

Versão candidata de 16/12/2026. Somente ambiente isolado com contas individuais de teste. A Presidência, a Contabilidade e o Jurídico ainda precisam homologar suas áreas. As respostas em [decisões e insumos](decisoes-e-insumos.md) continuam em aberto.

## Implantação controlada

1. Preserve a versão anterior do código e faça uma cópia consistente do banco e do armazenamento privado. Guarde separadamente as chaves de criptografia e autenticação. Teste a restauração em rede isolada.
2. Com Node 24 e PostgreSQL, rode `npm ci`, copie apenas as variáveis necessárias de `.env.example` para o ambiente de teste e aponte `DATABASE_URL` para uma base descartável. Use `npm run migrate` e confira a tabela `_migracoes`. A implantação automática deve ficar desativada. Não misture o banco de testes ao de produção.
3. Para o conjunto de testes, prepare bancos separados conforme as instruções de cada suíte e configure `TEST_DATABASE_URL` e `E2E_DATABASE_URL`. As suítes gravam, alteram e podem excluir dados sintéticos. Use `npm test -- --maxWorkers=1`, `npm run typecheck`, `npm run build` e `npm start`. O teste de matriz é reproduzível com `GERAR_MATRIZ=1 npm test -- tests/matriz-governanca.test.ts`.
4. Arquivos do cofre usam chave de 32 bytes hex em `DOCUMENTOS_CHAVE`. Exija TLS, disco protegido e cópia segura das chaves. O serviço de upload requer ClamAV local operacional. Sem ele, interrompa o envio e abra chamado. O limite individual é 3 MiB, e anexos simultâneos compartilham o limite do corpo HTTP. Não envie arquivos pessoais para serviços de conversão externos. Redimensione somente cópias destinadas à visualização.
5. O administrador técnico provisiona segredos individuais em `CRAC_TOTP`, um objeto JSON por UUID com segredos hexadecimais de 20 bytes ou mais. Cadastre o mesmo segredo em autenticador compatível, convertido para base32 por ferramenta institucional, com SHA-1, seis dígitos e intervalos de 30 segundos. Não registre chaves em chamados. Cada código só pode ser usado uma vez. No desligamento, revogue imediatamente sessões, acesso, chave e designação.
6. As ações críticas dos processos novos pedem senha e autenticador. Homologue mandatos em Processos e autorizações → Designações formais. A Presidência indicada precisa de outro aprovador elegível para o próprio mandato. Sem este, mantenha a etapa pendente para ato de designação verificado fora da aplicação e inserção controlada pelo responsável do banco. Nenhum mandato real foi criado.
7. Mantenha vazias as variáveis de gravação. Antes de qualquer ativação, defina o canal (`portal` ou `integrado`), ato formal e responsável contábil nas variáveis `FIN_CANAL_OFICIAL`, `FIN_ATO_APROVACAO` e `FIN_RESPONSAVEL_CONTABIL`. A quarta condição é `FIN_TITULOS_GRAVACAO` com aprovação explícita. A declaração de canal integrado não implementa um conector. Não ligue gravação se o outro sistema puder duplicar títulos. As variáveis não substituem o ato assinado.

## Treinamento curto e aceite por processo

Cada responsável deve reproduzir a linha em dois perfis, inclusive o perfil sem permissão. Registre identificador sintético, resultado, versão do código, horário, responsável e evidência minimizada. A coluna de aprovação em [perfis.csv](perfis.csv) começa pendente. Ela descreve as permissões de código e as transições de Processos. Revise também as condições por registro, equipe e centro antes de autorizar produção.

| Fluxo | Exercício prático | Responsáveis pelo aceite |
|---|---|---|
| 1. Recursos | Selecione duas entidades e contas. Compare limite, despesa, transferência, rendimento e disponibilidade por rubrica. Tente pagar com a conta errada. | Tesouraria e Contabilidade |
| 2. Compras | Habilite fornecedor sintético, compare propostas, aprove com outro usuário, receba parcialmente, confira NF e retenção. Confira no banco de teste o valor líquido, a guia e a soma das baixas. Importe extrato duas vezes e inspecione as diferenças. | Compras, Financeiro e Contabilidade |
| 3. Reembolso | Confira nota, justificativa de atraso e titularidade PF. Faça Presidente e Tesoureiro concordarem no mesmo limite. Outra pessoa do Financeiro gera o título e confirma a liquidação após comprovação. Arquive por pelo menos cinco anos, sujeito a prazo adicional aprovado. | Presidência, Tesouraria e Financeiro |
| 4. Futebol e folha | Compare uma proposta dentro e outra fora do limite. Converta uma reserva em contrato após revisão jurídica e assinatura de teste externa. Confira o vínculo, cálculo oficial e recibo somente após baixa. | Executivo, Jurídico e Contabilidade |
| 5. Admissão | Cadastre o vínculo, documentos e identidade PWA. Registre a entrega de tablet e mudança de local. Desligue, confira a saída e as sessões revogadas e inspecione acessórios antes da devolução. | RH, Patrimônio e TI |
| 6. Cozinha | Publique cardápio, confronte porções e histórico. Teste transferência suficiente e insuficiente, revise o rascunho, encaminhe por Compras, receba e confira consumo, perdas e estornos. | Nutrição, Cozinha e Almoxarifado |
| 7. Partida | Altere o horário na agenda. Reavalie prazos por departamento, reabra a escalação, confira o PDF interno e a visão de custos. Registre minutos e retorno. | Supervisão, comissão e Executivo |
| 8. Comercial | Teste exclusividade, pacote, entrega parcial da permuta, registro fiscal e venda devolvida. Inclua pauta e mídia e aprove com outro perfil. Confira o vínculo com a contrapartida sem publicar nada. | Comercial, Marketing, CRAC TV e Financeiro |
| 9. Fomento | Verifique certidão indisponível, diligência, saneamento, protocolo e fechamento. Compare cada item do CSV com o lançamento e extrato. A prévia pública requer revisão jurídica antes de qualquer uso externo. | Jurídico, Contabilidade e Presidência |
| 10. Suporte | Abra sugestão como usuário comum. O administrador faz a triagem sem revelar notas internas. Teste pesquisa ambígua, resposta restrita e acesso por URL direta. | Administração e TI |

## Decisões de acesso, privacidade e retenção

A matriz dos 14 perfis é o ponto de partida. A proposta para aprovação separa leitura, cadastro, edição, análise, autorização, baixa, exportação e administração. Limite as capacidades por entidade, centro e equipe. Separe os mandatos da Tesouraria, verificação de Contabilidade, publicação por editoria, logística e manutenção. Nenhum perfil deve ganhar administração geral para cumprir uma tarefa. Revise especialmente o alcance preexistente do administrador, a leitura do DM pela Presidência e pelo Executivo, o acesso do Comercial ao calendário compartilhado e o acesso à folha por entidade. Restrinja na infraestrutura o acesso ao banco, chaves e logs. Credencial de consulta externa deve ser exclusiva do clube e somente leitura.

| Dados | Finalidade e audiência proposta | Guarda e revisão |
|---|---|---|
| CPF, conta, Pix, prova | Validar favorecido. Financeiro e revisor competente | Mascarar na lista. Conferir vigência, revogar na mudança e preservar evidência |
| NF, extrato, guias e termo | Conciliação e controle. Financeiro, Contabilidade e responsáveis designados | Prazo por instrumento e matriz de guarda aprovada. Restringir os originais |
| Vínculo, salário e recibos | Formalização e quitação. RH, Jurídico, Financeiro e Presidência conforme competência | Histórico de atos e ajustes. Nenhum valor em alerta público ou ficha de imprensa |
| Saúde e aptidão | Assistência no DM. Somente disponibilidade liberada na operação | Segregar prontuário e controlar acesso profissional |
| Foto, pauta, presença | Identificação autorizada, publicação e presença em atividade | Revisar licença e prazo. Sem biometria ou rastreamento |
| Sugestão e registros de uso | Suporte técnico e auditoria | Minimizar anexos, restringir comentários e revisar retenção. Não reutilizar como treinamento automático |

O encarregado e o Jurídico devem identificar controlador, operador, finalidade, fundamento, compartilhamento e prazo por tratamento. A proteção conservadora de processos e a trilha imutável exigem política de descarte e anonimização antes de uso real. Não excluir evidências sob obrigação vigente. Solicitações de correção devem gerar eventos vinculados ao original. O encarregado avalia o tratamento adequado a cada incidente.

## Suporte, recuperação e contingência

Em erro de permissão ou exposição, interrompa a operação afetada, revogue sessões, isole o serviço, preserve logs mínimos e acione TI e encarregado. Em divergência financeira, suspenda a baixa ou o lote, mantenha extrato e comprovante, abra protocolo e reconcilie com duas pessoas. Na falta de serviço, registre em protocolo institucional numerado e faça conferência de duplicidade antes de reinserir. Incidentes urgentes seguem diretamente para assistência. Não registre prontuário no Financeiro.

Na reversão, bloqueie novas gravações e restaure código e banco compatíveis em ambiente paralelo. Compare migrações, contagens, anexos decifráveis, títulos, baixas, extratos e somas por fonte. Reconcilie manualmente atos ocorridos após a cópia antes de trocar a conexão. Só reabra com aval de TI, Presidência e Contabilidade. Não desfaça registros contábeis apagando tabelas. Defina e ensaie a janela máxima de perda e o tempo de recuperação com o provedor contratado.

No uso compartilhado, termine a sessão, feche os PDFs e remova downloads locais conforme a política. O service worker existente devolve uma página genérica sem conexão. Ainda é necessário confirmar instalação, sessão após logout, retorno pelo navegador, impressão e câmera em dispositivos físicos e redes lentas.

## Como reproduzir a suíte completa

Crie em uma instância PostgreSQL local isolada dois bancos **novos e vazios**, crac_qa e crac_e2e. O usuário de teste deve poder aplicar as migrações. Use autenticação local autorizada e as variáveis de conexão do terminal. O roteiro pressupõe Bash, Node 24, dependências de desenvolvimento instaladas e ausência de variáveis de produção. Ajuste a porta se necessário. Não execute as suítes apontando para dados reais.

```bash
export TEST_DATABASE_URL=postgresql://127.0.0.1:5432/crac_qa
export E2E_DATABASE_URL=postgresql://127.0.0.1:5432/crac_e2e
DATABASE_URL="$TEST_DATABASE_URL" npm run migrate
DATABASE_URL="$E2E_DATABASE_URL" npm run migrate
CONFIRMAR_BASES_SINTETICAS=sim node scripts/preparar-homologacao.mjs
DATABASE_URL="$E2E_DATABASE_URL" npm test -- --maxWorkers=1
npm run typecheck
npm run build
```

O preparador recusa bancos com registros operacionais nas tabelas verificadas. Ele pressupõe migrações recém-aplicadas. A configuração de pedido direto em crac_e2e existe exclusivamente para regressão do fluxo antigo. Não use esse banco como modelo de implantação. As contas criadas têm senha inutilizável. Para teste humano, provisione logins individuais na homologação, sem reaproveitar usuários ou sessões dos ensaios automáticos. Para repetir do zero use novos bancos descartáveis. A suíte pode gravar pela exceção de ambiente de teste. Nunca rode o portal com NODE_ENV de teste.

## Certidões e acompanhamento

O responsável técnico pode validar a execução isolada com `ROTINA_CERTIDOES=habilitada node --import tsx scripts/rotina-certidoes.ts` em servidor confiável de homologação com DATABASE_URL separado. O processo percorre as entidades ativas e registra contagens, com limite de 5 segundos na conexão e 15 por consulta. Verifique código de saída, tarefas por dia e por versão, repetição e falha simulada. Na falha, abra tarefa manual sem presumir regularidade. A agenda diária não foi instalada. Para ativá-la, definir responsável, fuso de São Paulo, horário, monitoramento, limite de tentativas e contingência. Revise datas e fontes com o Jurídico antes de marcar efeitos bloqueantes.

## Modelos e assinatura

1. Prepare modelos Word próprios para cada CNPJ, sem dados antigos. Na biblioteca, selecione a versão ativa enviada pelo Jurídico, informe vigência, aprovação, parecer e os campos exigidos, separados por vírgula. O pacote usa de um a quatro modelos. O texto principal de cada modelo precisa incluir `{situacao_documento}`, `{proposta_id}`, `{proposta_versao}`, `{parte_nome}` e `{clube_nome}`.
2. Outras variáveis disponíveis no lote são `{atleta_id}`, `{clube_cnpj}`, `{parte_documento}`, `{objeto}`, `{vigencia_inicio}`, `{vigencia_fim}`, `{mensal_proposto}`, `{beneficios_mensais}`, `{custo_unico}` e `{custo_reservado}`. Use campos simples no corpo. Não presuma distribuição de imagem ou salário com base no custo total. Revise manualmente cabeçalhos, rodapés, campos livres e dados complementares.
3. Com a proposta reservada, use Pacote de minutas esportivas e confira os DOCX e o manifesto de versões. A troca de dados do beneficiário, modelo ou proposta exige preparação nova. O lote prepara rascunhos para revisão. O registro formal de cada instrumento continua no Jurídico, com revisão, autorização e acompanhamento separados.
4. Confira representação e identidade, método aceito, PDF original e trilha. Após importação um segundo responsável deve conferir o resumo criptográfico. Em caso de divergência, registre o incidente e não valide. Não regrave o arquivo assinado.

## Termo de aceite por ciclo

| Área | Conferir | Responsável e data | Evidência e decisão |
|---|---|---|---|
| Presidência | Entidades, alçadas, designações, canal oficial, acesso e exceções | A designar | Pendente |
| Contabilidade | Saldos de abertura, fontes, folha, guias, conciliação e configurações | A designar | Pendente |
| Jurídico | Termos, certidões, minutas, assinaturas, privacidade e guarda | A designar | Pendente |
| TI e encarregado | Infraestrutura, antivírus, chaves, acessos, restauração e incidentes | A designar | Pendente |
| Gestor de cada área | Operação, treinamento e testes positivos e negativos da matriz | A designar | Pendente |

A cada ciclo, registre versão, base descartável usada, evidências, resultado e pendências com responsável e prazo. Mantenha encerrado o acesso de produção ao fluxo enquanto houver bloqueio correspondente. Nenhuma assinatura ou decisão está preenchida em nome do clube.
