# Ficha 360° e elenco profissional

A dimensão mestre é `squad.id`. O novo atalho da Presidência e as vistas de cards, campograma e tabela apontam para `/futebol/atletas/:id`. O campo é uma distribuição por posição, não uma escalação oficial. A busca do Assistente respeita entidade/equipe, abre nome exato único e oferece seleção para nomes ambíguos.

## Como alimentar
- **Folha e custos**: ao incluir ou editar a linha de Elenco, selecione o atleta pelo ID. A própria linha da folha fica vinculada (não há segunda folha nem associação automática por semelhança de nome). Uma linha válida por atleta/competência. Para importar folha antiga, faça as vinculações explicitamente; fechamento da folha permanece respeitado.
- **Futebol > Agenda > Jogo realizado**: comissão, executivo e administrador registram titularidade, minutos, gols e assistências. Zero é reservado a quem não jogou; campo sem dado não é presumido. O vínculo na data e a equipe são conferidos no servidor. Não se usa duração de GPS como minutagem de jogo.
- **Cozinha > Operação do dia**: depois de confirmar a produção profissional/geral, registre as porções individuais realmente servidas. Não excede as porções totais; zero permite corrigir atribuição, e produção estornada não entra no cálculo.
- **DM, Fisiologia, Nutrição, Estoque, RH e Jurídico**: a ficha consulta registros existentes pelo ID autorizado. A ficha não muda a permissão de edição de nenhum setor.

## Cálculos
- R$/minuto = remuneração vinculada à competência / minutos das partidas disputadas naquela competência; só se houver cobertura de todas as partidas realizadas em que o atleta era elegível e minutos positivos.
- R$/jogo segue a mesma regra, dividido pelos jogos disputados (minutos > 0).
- Remuneração e contratos são exibidos separadamente para evitar dupla contagem. Não é folha paga, custo contábil integral ou avaliação técnica.
- R$/porção = soma dos custos de ingredientes consumidos registrados na produção / porções servidas; custo atribuído = porções daquele atleta x valor de rateio não arredondado, arredondado no fim. Se algum ingrediente consumido não tem custo, fica indisponível. Não inclui energia, mão de obra e despesas não apropriadas. Não se deduz consumo individual por presença no alojamento.
- Suplementação: entrega confirmada vinculada ao movimento de estoque com custo histórico; movimento estornado não gera valor conhecido.
- Dados ausentes não se tornam zeros. Os totais da temporada são registros vinculados disponíveis, não extrapolações. Referência esportiva obedece às datas da temporada configurada.

## Segurança
Presidência e administrador veem os custos individuais. Os outros perfis não recebem dados da folha por esta ficha. O DM continua somente consulta para executivo e presidência. A leitura nutricional da Presidência é específica desta ficha, sem liberar edição individual na Nutrição. O PDF é gerado no servidor, no mesmo escopo de permissão, sem cache público e com registro de exportação.
