# CRAC | Revisão de 20 de dezembro de 2026

## Atualização do portal

A revisão acrescenta cinco perfis, protocolos internos, uma calculadora de proposta e um estudo reservado do Goiano 2027. Não há credenciais, folha real ou relação de usuários neste pacote. Os arquivos de carga são privados e ficam separados do código. Não os coloque em public, no repositório ou em variáveis públicas.

1. Faça uma cópia de segurança do banco e valide a restauração. Teste em homologação com um banco PostgreSQL compatível e a variável DATABASE_URL privada.
2. Instale as dependências com `npm ci`. Use `npm run migrate` ou `node --import tsx scripts/migrate.ts` com a mesma versão da aplicação. O histórico passa pelas migrações 060 e 061. Não repita cargas iniciais. Execute `npm run typecheck` e `npx next build --webpack`.
3. Confira a entidade ativa com sigla CRAC vinculada à previsão do Goiano. Confirme com a Presidência qual entidade responde pelo orçamento antes de oficializar dados. O estudo é uma hipótese gerencial, não faz rateios entre CNPJs.
4. Revise os testes abaixo, as autorizações individuais e a recuperação de acesso antes de disponibilizar esta revisão. A publicação do código não importa os dados.

## Dados de planejamento

Com o perfil Presidência vinculado a CRAC, abra Financeiro → Previsão do Goiano 2027 → Folha e captação. Importe CRAC_Cenario_Reservado.json. Confira a data, as quantidades, a divergência entre documentos e o motivo da revisão. Use Salvar estudo privado. A tela lista as últimas 12 revisões, vinculadas à versão do orçamento usada. A cópia HTML local funciona sem rede e pode exportar outro cenário. Não envie o HTML da Presidência aos negociadores nem a canais coletivos.

O arquivo usa os totais da aba Planilha1, conferidos com E3 a E35, E40 a E59 e E62. As linhas sem remuneração não foram consideradas como zero confirmado. A data é a de recebimento. Os dois recortes de dezembro no PDF permanecem separados, pois o rodapé difere das somas individuais. Os hashes SHA-256 do arquivo XLSX e do PDF servem para conferência com os originais. O JSON contém dados agregados em centavos e não autentica os originais. Não há importação de comprovantes clínicos nem de salários nominais.

A simulação começa com janeiro a março por hipótese, sem rateio de dias, e permite trocar o período. D65 a D67 fornecem estimativas editáveis, não uma tabela de incidências. Distribua as bases de carteira entre Associação e SAF sem repetir vínculos e sem usar o total global por padrão. Informe complementos mensais ainda não contabilizados e outros custos do mês. A partir de janeiro a comissão de negociação é sempre zero. A equipe técnica continua na folha. Para simular dezembro, confirme a parcela única antes de usar. Somente valores disponíveis para o mesmo objeto e período entram na cobertura. A diferença orçamentária é independente da meta de captação.

O Executivo acessa Futebol → Montagem do elenco → Simular proposta com encargos. A simulação não envia propostas ao banco. Na tela reservada da Presidência também é possível comparar uma proposta com o estudo do período. O impacto considera uma contratação adicional desde o início, cobrando o valor único uma vez e limitando os meses ao horizonte comum. Esse teste não é salvo. Uma nova contratação deve seguir o fluxo formal.

Não altere a previsão oficial até conciliar as divergências, definir o escopo da competição e validar a folha com a Contabilidade. O campo de comissão do editor anterior corresponde à comissão técnica. Não lance nele as comissões financeiras ou a totalidade dos funcionários. As chaves de gravação de títulos permanecem inalteradas.

## Contas

Com perfil Administrador, abra Configurações → Usuários → Preparar contas em lote. Escolha CRAC_Acessos_2027.json, confira os nomes e e-mails sugeridos e use Preparar contas desativadas. Um nome completo ou e-mail idêntico já existente fica para revisão. Contas setoriais anteriores continuam inalteradas. Verifique duplicidades e retire permissões antigas que não correspondam à função exercida. A carga não cria caixas de e-mail nem envia credenciais.

Cada usuário novo começa sem senha válida, sem entidade e sem sessão. Confira a identidade e a existência da caixa, só depois use Reativar. Antes de gerar uma nova senha, confirme o perfil em Revisar acesso, libere as entidades corretas em Configurações → Entidades e defina as equipes da Fisioterapia. Selecione Gerar nova senha e entregue a senha provisória pelo canal seguro do clube. A troca é obrigatória. Reveja designações e alçadas separadamente.

| Perfil | Ações nesta revisão |
| --- | --- |
| Vice-presidência e Tesouraria e conselho | Totais de títulos não cancelados por competência e entidade, mais solicitações à Presidência. Sem decisão bancária. |
| Auxiliar de lançamentos | Envia protocolos individuais com valor e referência documental. Vê os próprios protocolos e respostas. Sem relatórios ou somatórias. |
| Conferência de pagamentos | Confere ou devolve protocolos de despesa da respectiva entidade. A triagem não autoriza pagamento. |
| Supervisão de operações | Recebe tarefas com prazo, confirma conclusão, registra urgência e envia perguntas. |
| Presidência e Executivo | Atribuem tarefas à Supervisão. A Presidência responde a mensagens e registra ciência. O Executivo também registra urgências. |

As urgências até R$ 150 exigem motivo e referência. O registro dá visibilidade à Presidência, não concede dispensa de compras, habilitação, autorização ou pagamento. Na Rotina aparecem até 40 protocolos, com os pendentes e urgentes primeiro. O tratamento da CRAC Store precisa de confirmação pois dois responsáveis foram mencionados. Não foram concedidos novos poderes de tesouraria, de aprovação da conta bancária ou de acesso clínico por meio das novas funções.

## Conferência de implantação

Teste com dados fictícios. Importe o lote duas vezes e confirme que não cria duplicados. Teste desativação e retirada de entidade. Verifique o acesso direto a /goiano/custos com Presidência e depois com Executivo, Financeiro e Administrador. Confirme que só a Presidência vinculada consulta o estudo. Teste os centavos na proposta, a retirada das comissões financeiras em janeiro e a recusa de uma urgência de R$ 150,01. Confira que a simulação e o protocolo não geram títulos ou baixas.
