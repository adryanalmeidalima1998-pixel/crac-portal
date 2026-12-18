# Portal CRAC · versão para homologação das etapas 7 a 22

**16 de dezembro de 2026 · Ambiente de testes.** O pacote inclui o código das versões anteriores e implementações para todas as etapas deste ciclo. O aceite do clube continua pendente. A gravação financeira e as integrações reais permanecem desativadas por padrão. Não houve publicação, movimentação bancária, envio a fornecedor ou assinatura em nome do clube.

## Por onde começar

1. Consulte o [manual de homologação](homologacao/operacao.md). Prepare duas bases novas para a suíte e um ambiente separado para testes humanos. Não aplique as migrações diretamente ao banco de operação.
2. Em **Processos e autorizações**, escolha entidade e processo. Há 28 tipos de processo versionado, além das telas próprias dos módulos. Para conferir parcelas e favorecidos, use **Financeiro → Tesouraria**. As rotas principais são `/processos`, `/financeiro/tesouraria`, `/financeiro/conciliacao` e `/aprovacoes`.
3. Consulte as [25 decisões e insumos](homologacao/decisoes-e-insumos.md). Priorize entidade contratante, canal financeiro oficial, alçadas, termos e políticas. Use a [matriz de permissões](homologacao/perfis.csv) para registrar os testes por área.
4. Homologue primeiro o ciclo financeiro, depois futebol, RH e Jurídico, em seguida as rotinas operacionais e por último os conectores aprovados. O [plano de expansão](homologacao/integracoes-e-expansao.md) trata de custos, credenciais, licenças e comercialização.

## Escopo e pendências

| Etapa | Implementado ou integrado ao portal | Ainda necessário |
|---|---|---|
| 7 · Tesouraria | Titularidade e conta versionada, autenticação reforçada, revisão independente de alterações, rascunho de correção, autorização separada da baixa, comprovante e prévia de extrato. Reutiliza títulos, parcelas, baixas e conciliação. | Definir canal oficial, classificação de agências, contas e mandatos reais. O cadastro de agências requer configuração técnica. Banco e mensagens continuam manuais. |
| 8 · Reembolso e urgência | Solicitação por PF designada, prazo de dez dias, justificativa de atraso, controle de documento, decisões do Presidente e Tesoureiro, valor parcial, título único, dossiê e arquivamento. Assistência independente da autorização financeira. | Confirmar exceções, seguradoras, canais e guarda. Aceita NF-e, NFC-e e NFS-e, sem dispensa de nota. O terceiro conferente financeiro independente é uma escolha conservadora desta versão. |
| 9 · Regularidade | Certidões, tarefas sem repetição no dia, diligência condicionada, saneamento, próxima parcela, índice, demonstrativo, CSV, histórico e prévia agregada. | O demonstrativo acumula movimentos por fonte. Separar por parcela quando exigido e validar saldos a restituir. Alguns comprovantes são referenciados pelo índice. Revisar anexos e transparência. |
| 10 · Elenco | Cenários ligados à montagem, vagas, limites, alerta, propostas, reserva concorrente, expiração na nova reserva, liberação e conversão em contrato. | Validar montagens antigas, distribuição mensal e comparação global com o realizado. Meses proporcionais são informados com justificativa. |
| 11 · Pessoas | Admissão, pendências, vínculo formal, contrato, registro esportivo, presença e revogação ligada ao desligamento. | Completar listas por modalidade, automação por fim de vigência e validação de transferências, PJ e vínculos simultâneos. |
| 12 · Folha | Simulação de componentes, verificação de imagem e prêmio, evidência da Contabilidade, fechamento ligado à folha e ao título, recibo PDF por baixa. | Homologar regras por regime e competência. Conferir rateios, guias e ficha individual. Encargos oficiais e guias continuam com a Contabilidade. |
| 13 · Jurídico | Biblioteca por entidade, pacote de até quatro DOCX da mesma proposta, manifesto, campos obrigatórios, envelope, PDF assinado externamente, trilha e revisão independente. Simulador de eventos autenticados. | Fornecer modelos sanitizados e aprovados. Revisar cláusulas e formalizar cada instrumento no Jurídico. Sem assinatura remota ativa. |
| 14 · Patrimônio | Guarda, evidências, transferência, inventário, devolução e depreciação linear condicionada a política. | Validar inventário anual, frota, etiquetas e manutenção. Sem administração remota de dispositivos. |
| 15 · Jogos | Agenda e operação existentes, delegação por atleta e camisa, revisão, PDF interno e verificação de alteração da partida. | Homologar leiautes da federação, jogos em casa e fora, pós-jogo e custos de ponta a ponta. |
| 16 · Insumos | Previsão por cardápio, histórico de 28 dias, perdas, embalagem, estoque, transferência e rascunho na requisição de Compras. | Ampliar previsão de vários dias e farmácia por local. Validar consumo por porção. A entrada atual é por texto, sem voz. |
| 17 · Comercial | Direitos, exclusividade, proposta com três a cinco pacotes em PDF, permuta por recebimento, lote comercial e controle de repetição. | Homologar repasses e reversões por operador, contrapartidas e reconhecimento contábil. Sem leitura automática de loja ou bilheteria. |
| 18 · Comunicação | Marketing e CRAC TV, versões e aprovação editorial, evidência de publicação, foto vinculada ao atleta e ficha de imprensa em PDF. | Confirmar direitos de imagem e acesso ao calendário, finalizar kit coletivo e validar canais. Publicação externa manual. |
| 19 · Decisões | Central, alertas, ciência, sugestões com triagem e resposta, registro de entrevista. | Validar recortes por entidade, centro e equipe, substituições, prioridades da página inicial e prazos de atendimento. |
| 20 · Assistente | Consulta local por contexto e permissões, saldo por fonte, alternativas por vaga, pesos técnicos e parecer. | Concluir comandos de rascunho e validar cobertura de linguagem e custos. Salários desconhecidos continuam sem estimativa automática. |
| 21 · Segurança | Designações, cofre privado, verificação de versão, trilha, matriz de 14 perfis, preparação das bases e ensaio de recuperação. | Confirmar controles legados, descarte, antivírus, chaves, dispositivos físicos, câmera, PWA, rede lenta e acessibilidade. Executar os dez roteiros com as áreas. |
| 22 · Integrações | Catálogo de 13 frentes, fila de ensaio, versão, falha, nova tentativa e importação sintética idempotente. Inventário e plano separado. | Confirmar nomes, contratos, leiautes, custos e acessos. A prova de leitura é local. Faltam conectores e monitoramento de produção. |

## Evidências desta execução

| Verificação | Resultado observado |
|---|---|
| Compilação | TypeScript e compilação Next.js aprovados. Doze migrações novas de 046 a 057 aplicadas sobre as anteriores. |
| Suíte | 61 arquivos, 424 testes aprovados e um ignorado. O comparativo opcional de scouting depende do código de referência Athraven, ausente. A contagem inclui regressão do portal. |
| Reembolso | Pedido sintético de R$ 90,00 autorizado em R$ 60,00. A baixa de R$ 23,57 manteve o arquivamento bloqueado. A de R$ 36,43 permitiu encerrar. Um único título e R$ 40,00 restantes na fonte que recebeu R$ 100,00. |
| Fomento | Duas parcelas previstas de R$ 100,00. Um crédito efetivo de R$ 73,81. A conferência bloqueou a ausência de conciliação e exigiu nova montagem após a mudança no extrato. Diligência, resposta, novo protocolo e certidão foram exercitados. O PDF e o CSV registraram R$ 73,81. |
| Reserva e documentos | Duas tentativas simultâneas de reservar R$ 60,00 em limite de R$ 100,00 resultaram em uma reserva. Os testes conferiram a mesma versão nos dois DOCX e rejeitaram campo obrigatório ausente, hash divergente e modelo inativo. |
| Navegação | Chromium com janelas de 390, 768 e 1.360 px. Em 37 acessos com nove perfis, 35 retornaram 200 e dois acessos restritos retornaram 404. A página não excedeu a largura da janela nos casos medidos. Sugestão registrada pelo formulário e consultada pela administração. |
| Exportação | Financeiro obteve ZIP interno e PDF agregado. Cozinha recebeu 403 para ambos. O ZIP sintético abriu com demonstrativo, índice e histórico. A prévia continua restrita e sujeita à revisão antes de publicação. |
| Restauração | Banco local desligado, copiado e restaurado em outra instância. Recuperadas 52 migrações, 84 eventos e 24 baixas. Nenhuma baixa sem lançamento e nenhuma diferença entre valor da baixa mais juros e multa menos desconto e o lançamento associado. |

Os resultados medem os casos executados. A recuperação foi uma cópia física local de base sintética. Não comprova recuperação em nuvem, restauração das chaves ou conciliação integral dos extratos do clube. O ClamAV estava indisponível. Os testes de transição simularam a camada de anexos e alguns atos de autenticação. Os controles de produção foram mantidos.

Consulte [navegação](homologacao/navegacao.csv), [prévia sintética](homologacao/previa-sintetica.pdf), [capturas de tela](homologacao/telas/) e [inventário de licenças declaradas](homologacao/licencas.csv). O código principal está em `src/server/governanca`, `src/server/finance/tesouraria.ts`, `src/app/(app)/processos` e `src/app/api`. Os cenários adicionais estão nos testes de processos, tesouraria, pacote jurídico e matriz de governança.
