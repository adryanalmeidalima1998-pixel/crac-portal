# Assistente CRAC — relatório técnico v1

## Arquitetura
O Assistente CRAC é um assistente especializado, e não um LLM generativo. Todos os 14 perfis autenticados recebem a interface global no layout, com sugestões limitadas ao acesso. A página `/inteligencia` utiliza o mesmo componente. A conversa fica apenas no estado do componente durante a sessão de navegação; fechar a janela não descarta o histórico imediato. Nenhuma API externa de IA, GPU, serviço contínuo ou computador pessoal é necessário.

A classificação usa centróides supervisionados de TF-IDF (palavras, bigramas de palavras e trigramas de caracteres) com vetores esparsos normalizados e quantizados. O script aprende pesos e centróides a partir dos exemplos rotulados; o artefato é carregado na função Node da aplicação, sem retreinar na requisição. A pontuação é similaridade, não probabilidade. Limiar de 0,20 e margem de 0,10 foram selecionados exclusivamente no conjunto de calibração por acerto e penalização de roteamento incorreto/aceitação de desconhecidos. Regras complementares tratam elipses de contexto, identificadores, intenção inequívoca, segurança e ambiguidade. O modelo não gera SQL ou código.

### Fluxo
1. Validar a sessão, tamanho da entrada (3–400 caracteres) e limite persistente de 20 chamadas/minuto/usuário.
2. Carregar o artefato ativo e classificar intenção; extrair parâmetros com validação de datas, números e unidades.
3. Consultar catálogo fixo, menu e permissões; revalidar no serviço de origem.
4. Navegar por rota autorizada, devolver cartões de registros reais ou consultar indicadores consolidados. Em baixa confiança, pedir escolha/reformulação.
5. Para formulário, sugerir somente campos seguros. Não gravar, enviar, pagar ou aprovar por conta própria. Fluxos e confirmações originais continuam responsáveis por qualquer alteração.
6. Registrar evento de classificação/execução e duração sem armazenar pergunta, resposta, valores, nomes ou parâmetros. O ID do usuário vincula exclusivamente seu feedback ao evento; não é exibido na administração.

### Catálogo
51 intenções especializadas, além da navegação por rótulo exato das outras telas existentes e autorizadas.

- Gestão: pendências, panorama, relatórios e central de aprovações.
- Compras: requisitar, pedido direto, localizar/listar requisições e pedidos por número/status, gestão e cotações.
- Financeiro: indicadores consolidados por temporada/mês, despesas por natureza quando correspondente ao cadastro, contas a pagar/receber, conferência explícita antes de abrir pagamento, caixa, orçamento, indicadores.
- Jurídico: contratos/lista, vigências (inclusive intervalo de mês), minutas e modelos.
- Futebol: calendário semanal com data correta, elenco, atleta por nome ou ID, equipes, custo planejado.
- Saúde: DM, disponibilidade, tratamentos e materiais segundo as permissões; prontuário não é disponibilizado a perfis não autorizados.
- Performance: sessões/fisiologia, bem-estar/PSE, acumulado semanal, importação GPS.
- Estoque: saldos, entrada, baixa, inventário e transferência.
- Nutrição: cardápio, cozinha e suplementação.
- RH: indicadores, busca de colaborador e lotação (agregada para cozinha).
- Scouting: central e monitoramento. A pasta `ml/` não foi alterada.
- Comercial: patrocínios e calendário editorial/CRAC TV.
- Patrimônio: indicadores e manutenção.
- Operação: jogos e checklists.

## Avaliação reproduzível do artefato v1
Treino: 320 frases rotuladas; 51 classes. Calibração e teste são separados e não entram no treino. Teste: 63 frases sintéticas, 51 reconhecíveis e 12 desconhecidas. O painel apresenta métricas por intenção, inclusive as falhas.

- Acertos aceitos: 41; aceitos: 44; total rejeitado: 19.
- Precisão dos aceitos: 93,18%; recall das intenções conhecidas: 80,39%; F1: 86,32%.
- Erros de roteamento do classificador bruto: 3; desconhecidos aceitos: 2. A camada operacional possui guardas complementares e escolhas de desambiguação; não afirmamos que a precisão observada seja precisão de produção.
- O teste inicial tem apenas uma frase independente por intenção; ampliar a avaliação com exemplos desidentificados reais antes de considerar maturidade alta.

## Aprendizado supervisionado
Apenas Administrador acessa `/inteligencia/aprendizado`. O painel mostra eventos recentes (30 dias), erros, feedback, classificação, revisão e tempo médio; resolução correta é calculada somente sobre revisões explícitas. Uma classificação reconhecida não prova que a resposta foi útil. Exemplos sintéticos passam por proposta, revisão e aprovação. O painel não coleta o texto original automaticamente; reproduza um exemplo sem dados pessoais.

1. Exporte exemplos aprovados (JSON) pelo painel.
2. No repositório: `npm run ia:treinar -- v2 exemplos-assistente-crac.json`.
3. Verifique conflitos, ausência de dados reais no dataset, métricas e exemplos novos em avaliação independente; versões já existentes não são sobrescritas.
4. Execute `npm run typecheck`, `npm test`, `npm run build`. Commit do artefato novo e índice gerado, sem os exemplos brutos pessoais. Nunca publique modelo regressivo.
5. Após deploy, selecione a versão treinada no painel e confirme. Reversão: selecione uma versão anterior ainda incluída no repositório. A v1 é o fallback inicial; não há modelo anterior treinado nesta primeira entrega.

## Arquivos principais
- `src/lib/assistente/catalogo.ts`, `modelo.ts`, `modelos/index.ts`, `modelos/v1.json`, `parametros.ts`, `roteamento.ts`.
- `treinamento/assistente/exemplos.ts`, `scripts/treinar-assistente.ts`.
- `src/server/inteligencia.ts`, `src/server/actions/inteligencia.ts`, `src/server/assistente/aprendizado.ts`, `src/server/actions/aprendizado.ts`.
- `src/components/assistente-crac.tsx`, CSS responsivo, layout autenticado, página de inteligência e painel administrativo, API de exportação.
- `db/migrations/034_assistente_crac.sql`: tabelas aditivas de limite, eventos, exemplos, configuração e publicações.
- Formulário de requisição (pré-preenchimento validado), lista e consulta jurídica (período de vigência), mapa de módulos.
- `tests/assistente-crac.test.ts`, `tests/assistente-execucao.test.ts` e testes existentes.

## Limitações e próximos passos
O assistente não redige livremente contratos, não executa transferências financeiras, não altera prontuários, não envia mensagens externas e não faz consultas arbitrárias. Formulários nativos exigem completar os dados que não puderem ser extraídos. O treinamento e publicação de artefatos novos são realizados por script/commit; não por uma função web de longa duração. Toda ação opera dentro das permissões reais. Não existe custo por chamada a um modelo externo, mas a infraestrutura Vercel/PostgreSQL continua sujeita aos limites e custos contratados. A revisão manual supervisionada é indispensável; avaliação de produção não é inferida do conjunto sintético. O painel limita a consulta a 30 dias; retenção física dos eventos deve ser definida pelo clube antes de automatizar expurgo de dados.
