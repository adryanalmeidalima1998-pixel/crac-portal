# Portal CRAC • Presidência e Goiano 2027

Base de 16/12/2026. Revisão de 18/12/2026. Este arquivo descreve o pacote de código para homologação. Os registros do clube não foram consultados. A matriz por função está em [perfis.csv](homologacao/perfis.csv). Os roteiros e imagens de versões passadas descrevem a versão da época.

## 1. Previsão do Goiano

A migração 058 cria uma única primeira revisão no cadastro com nome curto CRAC, temporada 2027, competição Goiano. A referência de R$ 1.500.000,00 vem da mensagem da Presidência de 18/12/2026. O campo de abrangência começa pendente, sem mês, percentual, custo ou saldo presumido. Se o cadastro não usar exatamente esse nome curto, identifique a entidade correta antes da migração. A rotina não cria CNPJ nem distribui valores entre entidades.

Em Financeiro → Previsão do Goiano 2027, a Presidência e a administração podem revisar o valor, o escopo e o alerta. O Financeiro vinculado pode revisar totais, data e critérios. Os demais perfis ficam fora da previsão. O Executivo mantém as simulações das vagas em Futebol. O valor exibido na página inicial utiliza a revisão mais recente.

1. Confirmar com Thadeu se o período inclui pré-temporada, comissão e demais custos operacionais e se a referência corresponde à folha ou à competição inteira.
2. Quando Guilherme entregar a folha, usar os totais por mês. Digitar ou baixar o modelo, preencher e importar o CSV em UTF-8, separado por ponto e vírgula. O leitor aceita o cabeçalho exato do [modelo](modelo-goiano.csv), no máximo 24 meses e 32 KB. Não incluir nomes, CPF, chaves ou contas.
3. Informar o mês no formato AAAA-MM. Em atletas e comissão, informar os custos já contratados. Em encargos, incluir encargos e benefícios adicionais ainda não contabilizados. Em negociações, usar apenas o custo integral ainda em análise. Ao contratar, retirar a mesma proposta dessa coluna. Em operação, informar outros custos da competição ou deixar vazio no modo somente folha.
4. Usar vírgula para centavos. Zero significa custo confirmado em zero. O campo vazio é uma pendência. A prévia substitui as linhas mensais do formulário. O arquivo bruto permanece no dispositivo. A prévia não grava nada até salvar uma nova versão.
5. Registrar data da folha, critério, escopo, motivo e conferir os totais. A margem é a referência menos os custos informados, incluindo negociações. O sinal negativo indica excesso. O simulador adicional é local. Havendo alteração simultânea, recarregar e comparar as versões.
6. O histórico é preservado no banco. A tela mostra as 25 revisões mais recentes. Uma correção é feita em nova versão. O caixa, os títulos, as reservas e o orçamento anual permanecem independentes da simulação. A importação agregada não identifica automaticamente um atleta duplicado em colunas diferentes.

## 2. Acessos e rotina

- Em Usuários, selecionar perfil e entidade inicial. O administrador continua com alcance global. Revisar acesso permite mudar perfil, encerrar sessões e registrar o motivo. Conferir os vínculos e mandatos formais separadamente.
- Para fisioterapia, selecionar uma conta individual, entrar em Revisar acesso e marcar as equipes. Os atletas devem estar vinculados às equipes da entidade. A tela grava no DM e permite consultar os últimos 12 registros próprios. Não há preenchimento de diagnóstico nessa tela. Revogar e revisar ao trocar o aparelho ou a função.
- O perfil Executivo mantém montagem, propostas próprias, partidas e scouting. Perde compras, contratos finais e prontuário. Presidência e Executivo consultam disponibilidade esportiva. Essas mudanças abrangem as funções inteiras. Não houve atribuição automática a Guilherme, Vitinho ou outra pessoa.
- Verificar antes da implantação se os antigos aprovadores de compras precisam de substituto. Uma alçada antiga do Executivo não serve como autorização. Testar também o acesso às equipes, históricos e exportações com os vínculos reais em ambiente controlado.
- A página inicial passou a listar os próximos sete dias na agenda compartilhada. A Presidência tem acesso rápido a urgências, informes para entrevistas, propostas de atletas e recursos por entidade.

## 3. Da compra à prestação

- A requisição consulta as condições vigentes por entidade, modalidade, fonte e estimativa. O pedido revalida a regra. Manter as políticas do clube documentadas, inclusive mínimo de cotações, exceções e calendário. Nenhuma escolha de 15 ou 20 dias foi presumida.
- Reutilizar habilitação, conferência fiscal, retenções, titularidade, conciliação, comprovantes e dupla decisão de reembolso existentes. A aprovação de compra não liquida um título. Não houve alteração na chave FIN_TITULOS_GRAVACAO.
- Em Fontes, filtrar por entidade, conta e fonte. O CSV usa o mesmo recorte. O saldo vinculado e o saldo bancário conciliado têm origens distintas. Em Urgência, conferir o extrato, a atualização e as restrições sem condicionar a assistência ao preenchimento.
- Em Prestação, identificar período, parcela e cláusula sobre aprovação externa. Cada demonstrativo usa movimentos da fonte naquele intervalo e a rubrica do desembolso quando houver. Períodos sobrepostos na mesma rubrica exigem revisão. Se o termo requer repartir um movimento entre parcelas simultâneas, a atribuição precisa de análise e detalhamento antes do fechamento. Não há rateio presumido por parcela.
- Para prestação antiga em rascunho, usar Revisar período e cláusula. Para uma já em conferência, reabrir primeiro. Preservar o índice protocolado. Se a regra anterior não estiver registrada, a nova minuta exige comprovação de aceite. Saneamento e protocolo seguem as condições do instrumento.

## 4. Operação esportiva e áreas de apoio

- Em Futebol, acessar vagas, comparação de candidatos e propostas. O custo informado para cada alternativa fica associado ao período e à origem. O teto simulado de comparação deve ser confirmado pela Presidência. A reserva formal continua sujeita a limite aprovado e reforço financeiro quando aplicável.
- Comercial, Marketing, CRAC TV e Store têm entradas separadas. O calendário e os arquivos consideram entidade, autoria, responsável e designação. Conteúdos em revisão precisam voltar à produção para alterar anexos. A Store preserva a prévia e conferência de lotes, sem criar uma receita paralela.
- Em Patrimônio, conferir a guarda e a devolução de bens. Em Previsão de insumos, informar um dia ou até 31 dias corridos com as mesmas unidades e locais. A necessidade agrega os cardápios e desconta o estoque uma vez. O pedido fica em rascunho.
- Em Processos, registrar decisões da reunião, evidências e responsáveis. A validação operacional segue quatro etapas em sequência. A homologação da diretoria ainda é necessária. As decisões registradas não reconfiguram automaticamente os sistemas.

## 5. Implantação e limites

1. Fazer cópia do banco e testar a restauração. Validar em homologação o cadastro da entidade CRAC, a administração e a existência das migrações anteriores. Usar o código e o banco da mesma revisão.
2. Instalar as dependências e configurar DATABASE_URL em ambiente privado. Aplicar as migrações em ordem com npm run migrate. O código novo usa as migrações 058 e 059. Não repetir manualmente a carga inicial.
3. Executar npm run typecheck e npx next build --webpack. Na validação local foram usados Node 24, PostgreSQL isolado, Next.js e Chromium. O script de homologação só deve ser usado com bases novas descartáveis, conforme docs/ETAPAS_7_22.md.
4. Entrar com as contas de teste de cada função, validar o isolamento dos dados, revisar as oito decisões e definir as responsabilidades contábeis. Publicar apenas na infraestrutura autorizada. Para reverter a implantação, preservar as revisões gravadas e restaurar uma cópia consistente da aplicação e do banco.

Ficam pendentes os dados da folha, as alçadas efetivas, os instrumentos e valores aprovados, as regras fiscais e contábeis, as credenciais e os contratos externos. CAPT, bancos, certidões automáticas, envio de mensagens, assinatura externa e integração com federação ou fornecedor de logística não foram conectados. A captura de pedidos de voz e o reconhecimento facial não foram implantados. Não houve acesso a contas pessoais. A validação técnica local não substitui o aceite do clube.

## 6. Verificação local de 18/12/2026

O build de produção com Webpack concluiu as 179 páginas da etapa de geração. Os 62 arquivos de teste passaram, com 432 testes aprovados e uma comparação opcional ignorada por ausência do repositório Athraven de referência. Foram usados bancos locais distintos, com 59 migrações aplicadas e dados sintéticos.

No Chromium foram verificadas 25 combinações de perfil e rota, incluindo cinco recusas esperadas. Em 390 pixels de largura, a página do Goiano não apresentou rolagem horizontal. A importação de cinco componentes fictícios de R$ 25.100,01 resultou em R$ 125.500,05 de custo e margem de R$ 1.374.499,95 na segunda revisão. Os valores desse teste estão fora da carga inicial. O cadastro de uma conta de fisioterapia foi testado com o perfil de administrador.

| Perfil de teste | Rota | Resultado observado |
| --- | --- | --- |
| presidencia | `/goiano` | Página carregada |
| presidencia | `/` | Página carregada |
| presidencia | `/processos?tipo=urgencia` | Página carregada |
| presidencia | `/financeiro/fontes` | Página carregada |
| presidencia | `/aprovacoes` | Página carregada |
| presidencia | `/processos?tipo=piloto` | Página carregada |
| presidencia | `/processos?tipo=prestacao` | Página carregada |
| presidencia | `/processos?tipo=entrevista` | Página carregada |
| admin | `/usuarios` | Página carregada |
| admin | `/goiano` | Página carregada |
| executivo | `/goiano` | Acesso negado |
| executivo | `/compras/requisicoes` | Acesso negado |
| executivo | `/dm` | Acesso negado |
| executivo | `/processos?tipo=selecao` | Página carregada |
| executivo | `/futebol/montagem` | Página carregada |
| fisioterapia | `/` | Página carregada |
| fisioterapia | `/dm` | Acesso negado |
| fisioterapia | `/goiano` | Acesso negado |
| comercial | `/marketing` | Página carregada |
| comercial | `/crac-tv` | Página carregada |
| comercial | `/store` | Página carregada |
| financeiro | `/goiano` | Página carregada |
| financeiro | `/processos?tipo=pauta` | Página carregada |
| nutricao | `/processos?tipo=insumos` | Página carregada |
| nutricao | `/compras/requisicoes/nova` | Página carregada |
