# Configurações e validação integrada (Etapa 17)

## Configurações: quem faz o quê

Cada operação tem dono (recurso `cfg.config` em `src/lib/permissoes.ts`). A tela e a gravação conferem a mesma regra.

| Operação | Rota | Administrador | Presidência | Executivo |
| --- | --- | --- | --- | --- |
| Pendências de definição | /configuracoes | sim | sim | |
| Usuários e perfil de cada um | /usuarios | sim | | |
| Perfis e permissões (matriz) | /configuracoes/permissoes | consulta | consulta | |
| Auditoria (filtro e Excel) | /configuracoes/auditoria | sim | sim | |
| Entidades e acesso por entidade | /configuracoes/entidades | sim | | |
| Centros de custo | /configuracoes/centros-de-custo | sim | sim | |
| Naturezas financeiras | /configuracoes/naturezas | sim | sim | |
| Temporadas | /configuracoes/temporadas | sim | sim | sim |
| Alçadas e regras de compras | /configuracoes/alcadas | sim | sim | |
| Numeração de documentos | /configuracoes/numeracao | sim | | |

Decisões desta etapa:
- **Permissões ficam no código.** A matriz mostra exatamente o que o servidor aplica. Mudar o que um perfil faz é
  alteração revisada (fica no histórico do repositório); mudar o perfil de uma pessoa é em Usuários.
- **Numeração só avança.** Serve para continuar um controle anterior; voltar geraria número repetido.
- **Temporada atual** vira o padrão do seletor no Futebol (Profissional e Base), do funil comercial, da importação
  comercial, da nova oportunidade e da promoção de atleta.

## Notificações (sino e "Minhas pendências")

Consolidadas em `src/server/pendencias.ts`, sempre dentro do que o perfil acessa:
- aprovações: requisições, pedidos, minutas para revisão e para aprovação;
- contratos vencendo em 60 dias (jurídico) e locações perto do fim (patrimônio);
- **estoque abaixo do mínimo** (novo): almoxarifado e Compras, com link para os itens filtrados;
- financeiro vencido e a vencer, contrapartidas atrasadas, manutenção, nutrição, DM e fisiologia;
- pendências de definição para administrador e presidência.

## Conferência de acesso (todos os perfis)

Feita com um usuário simulado de cada um dos 14 perfis, no ambiente de desenvolvimento:
- **Endereço direto:** as 158 páginas do portal (com um registro real em cada rota com id) abertas por todos os
  perfis. Nenhuma página abriu fora do que o menu do perfil mostra. Ajustes feitos: o cadastro do elenco ficou
  só para quem edita, já que a comissão técnica consulta as próprias equipes em Futebol; e a tela "Gerar minuta"
  passou a aparecer para o administrativo, que já elaborava as minutas de locação.
- **APIs e exportações:** 30 endereços (Excel, PDF, CSV, JSON) por perfil e sem login: cada um responde só para
  os perfis da área; sem login, 401 ou 404.
- **Busca:** passou a usar as mesmas consultas das listas (requisições, pedidos, contratos, oportunidades, itens
  de estoque) e o elenco só das equipes que o usuário vê. Antes, quem tinha a área Futebol encontrava qualquer
  atleta pelo nome.
- **Notificações:** só itens das áreas do perfil (teste automático).

## Processos ponta a ponta (perfis simulados, dados fictícios)

`tests/integrado.e2e.test.ts` (roda com `E2E_DATABASE_URL`) e a conferência nas telas:
1. **Alimentos até a cozinha:** a nutrição publica o cardápio; a cozinha pede o que falta; o executivo aprova; o
   comprador faz o pedido; o almoxarifado recebe (nota e título); a cozinha transfere e confirma o preparo.
   Conferido: 4 movimentos ligados (recebimento, transferência saída e entrada, consumo); saldo de 0,2 kg na
   cozinha; pedido com a requisição e o recebimento; título de R$ 34,00 em contas a pagar.
2. **Pedido até a conta a pagar:** o comprador não aprova o próprio pedido; o executivo aprova; o pedido aparece
   como compromisso de R$ 480,00; o recebimento gera o CP com 2 parcelas; a 1ª é paga. Conferido no título, em
   contas a pagar, no fluxo e no gerencial (240 em aberto e 240 realizado, sem duplicar).
3. **Patrocínio até a contrapartida:** oportunidade, proposta e contrapartida (comercial); minuta, revisão
   (jurídico), aprovação (presidência) e assinatura; o título CR de 3 parcelas nasce na assinatura; a 1ª é
   recebida; a contrapartida só é entregue com evidência. Conferido na oportunidade (contratada), no contrato, no
   título e no painel comercial.
4. **Base ao profissional:** atleta vinculado ao Sub-20; o treinador do Sub-20 não promove; o executivo promove.
   Conferido: some do Sub-20, aparece no Profissional como promovido, ficha com o histórico das duas equipes, e o
   treinador do Sub-20 deixa de abrir a ficha e de achá-lo na busca.

## Definições ainda pendentes do clube

Registradas em Configurações > Pendências de definição (cada uma com quem decide e onde):

| Tema | Pendência | O que falta |
| --- | --- | --- |
| Alçadas | alcadas_compras, regras_compras | Confirmar quem aprova, até quanto e por centro de custo; número de cotações e limite do pedido direto (hoje: provisórios) |
| Modelos jurídicos | modelos_contrato, regras_contrato | Modelos de Word aprovados pelo jurídico; regras financeiras de cada tipo de contrato |
| CRAC Propriedades | entidade_crac_propriedades, escopo_crac_propriedades | Se é entidade própria (CNPJ, conta, centro de custo) e quais imóveis e receitas são dela |
| Planilha atual | planilha_atual, planilha_comercial | Até quando a planilha financeira segue em paralelo e a partir de que mês o portal é a fonte única; enviar a planilha comercial real |
| Fluxos financeiros oficiais | integracao_financeira, emissao_fiscal, fonte_bancaria, orcamento_inicial | Sistema financeiro oficial (a gravação de títulos segue desligada em produção), quem emite a nota de receita, fonte do extrato e orçamento inicial |
| Cadastro | cnpj_clube | CNPJ do clube nos documentos |
| Scouting | fonte_base_radar | Fonte do acervo do Base Radar |
