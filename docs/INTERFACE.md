# Interface do Portal CRAC

Versão para homologação de 16 de dezembro de 2026. Esta atualização parte do pacote das etapas 7 a 22 e mantém os módulos e documentos das etapas anteriores. O pacote contém o projeto completo. As imagens de homologações antigas registram as versões anteriores.

## O que muda no uso diário

- O cabeçalho reúne busca, assistente, alertas e menu da conta. Use Ctrl + K ou ⌘ + K para buscar no portal. Use Esc para fechar a busca.
- O menu lateral agrupa as áreas e destaca o módulo atual. Pode ser recolhido no computador e aberto pelo botão de menu no celular.
- A tela inicial vai direto às tarefas, sem banner de apresentação. Na página padrão, os quatro primeiros atalhos secundários ficam visíveis. Use **Mais atalhos** para os demais. A Presidência mantém a escolha de competência junto ao título, com os indicadores financeiros reunidos logo abaixo.
- Em **Pendências por assunto**, selecione uma prioridade para filtrar os grupos e use a busca para localizar um tema ou setor. Selecione a mesma prioridade novamente para desmarcar. A página mostra até quatro grupos por vez. Os números da fila indicam grupos de alertas. O sino do cabeçalho conserva a contagem individual de itens prevista pelo módulo.
- Em Compras, as fichas de requisição mostram o protocolo e a situação no topo. Em Contas a pagar e a receber, o saldo tem destaque separado do valor total. A consulta usa os registros e valores de origem, sem recalcular pagamentos.
- Nas coleções com fichas, o seletor **Comparar em colunas** permite conferir vários registros lado a lado. **Todos os campos** revela os dados complementares quando disponíveis. Matrizes e relatórios que dependem das colunas preservam sua organização.
- **Buscar aqui** procura nos registros já carregados. Para consultar o banco inteiro, use os filtros específicos da área quando disponíveis. A paginação visual não recalcula os totais do servidor. Em impressões, prevalecem as regras do relatório.
- O portal carrega localmente Big John PRO nos títulos de página e na marca, e Manrope variável em textos, números e controles. Os arquivos são os fornecidos em Fontes.zip. Os termos que os acompanham estão em public/tipo/readme.txt e public/tipo/OFL.txt. O pacote de atualização não distribui Pier Sans, Sequel Demo ou Munich, identificadas no LEIA-ME do material recebido como versões de uso pessoal. Os modelos de documentos impressos continuam com as fontes que já utilizavam.

## Perfis e publicação

A navegação autenticada utiliza o perfil da sessão, a lista de módulos autorizados e as permissões existentes no servidor. A atualização dispensa ativação visual individual. Não altera as permissões de negócio, o banco, as chaves ou a exigência de aprovação para FIN_TITULOS_GRAVACAO. Não houve publicação no ambiente do clube.

Para homologar, siga o roteiro de configuração do projeto e use uma base de testes. Faça a instalação com npm ci, valide com npm run typecheck, compile com npm run build e execute com npm run start no ambiente preparado. O projeto entregue exclui arquivos de ambiente privados e diretórios gerados. A nova interface não exige migração adicional em relação ao pacote das etapas 7 a 22.

## Verificação local

- Chromium com dados sintéticos e uma sessão de teste por perfil. As 14 páginas iniciais foram abertas em 390 e 1366 pixels de largura. 
- 65 verificações de carregamento, incluindo repetições por tamanho ou perfil. Todas retornaram HTTP 200, sem transbordamento horizontal do documento. Há áreas com rolagem interna intencional. Consulte [o registro de telas](verificacao-interface.csv).
- Foram verificadas as fontes dos títulos e dos textos nos 14 perfis em duas larguras. O teste da fila de assuntos incluiu filtro por prioridade, página seguinte e anterior, busca vazia e limpeza. Foram exercitados o menu móvel, a abertura do assistente, a busca global, o menu de conta e os atalhos adicionais. A alternância entre fichas e colunas foi verificada em contas a pagar, parceiros, usuários, requisições de compra e itens do estoque.
- A verificação de tipos e a compilação de produção passaram. Na suíte automatizada, 424 testes passaram em 61 arquivos. A comparação opcional do scouting com a plataforma Athraven foi ignorada porque a referência externa não estava presente.
- Os testes cobrem os casos descritos. Permanece a necessidade de homologar com a equipe antes de publicar, incluindo cenários de impressão, navegadores e dispositivos físicos do clube e operações de ponta a ponta com as respectivas permissões.

## Manutenção

A fila da tela inicial fica em src/app/(app)/fila-inicio.tsx. O layout comum está em src/app/(app)/layout.tsx e src/components/nav.tsx. A apresentação compartilhada está em src/app/portal.css e src/app/colecoes.css. O componente src/components/acervo.tsx reutiliza os elementos das coleções, sem duplicar formulários. O atributo matriz mantém o alinhamento das colunas em tabelas comparativas. Os estilos específicos das áreas permanecem nos respectivos módulos.
