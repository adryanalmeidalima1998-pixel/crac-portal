# Validação das etapas 1–3 (12/12/2026)

## Resultados observados
- Base main c6f692e671d11ab3cb0ff3d61939c55bacf1b906. Migrações 036, 037 e 038 aplicadas em ramo Neon separado de homologação; nenhuma operação financeira real criada.
- `npm run typecheck`: aprovado.
- `npm test`: 277 aprovados, 90 omitidos (17 arquivos de integração dependem de conexão direta a um banco de testes). O ambiente de execução não resolveu o host Neon (EAI_AGAIN); não equivale à aprovação desses testes.
- `npm run build`: aprovado na validação local anterior aos últimos ajustes de bloqueio de contas e aviso de saldo; repetir na versão final e verificar o preview.
- `tests/sql/governanca-2027.sql`: executado duas vezes com sucesso em ramo de homologação. Cenário com contas de mesma agência/número em entidades distintas, termos e rubricas separados, recebimento parcial, compra, rateio, comprometimento, baixa parcial, estorno, restituição, remanejamento, tentativa de alocação incompatível, validação de conta e reconciliação de extrato (saldo sintético de R$ 600,00). O segundo teste incluiu a função de proteção final.
- Nenhum dado bancário real ou documento privado copiado para código ou fixtures. Dados cadastrais de entidades e contas permanecem pendentes de confirmação autenticada.
- O flag FIN_TITULOS_GRAVACAO não estava presente na produção antes da implementação. Não alterado.

## Limites e próximos testes
- Conferir acesso direto a todas as rotas, APIs, ações, PDFs, busca, assistente e alertas de cada perfil com usuários de teste e banco isolado. A revisão estática e alguns guardas negativos não equivalem à cobertura completa.
- Validar mobile/PWA e formulário DOCX de ponta a ponta com documento autorizado. A prévia não ativa contas; revisão humana de titularidade e saldo.
- Não habilitar transferências interentidades, fontes públicas, pagamentos, integração bancária ou contabilização oficial por presunção.
- Fluxo de caixa sem saldo comprovado mostra movimento acumulado; não afirmar saldo em conta. Reconciliar extrato integral, saldos iniciais e origens legadas antes de homologar números da Presidência.
- Repetir suíte DB com URL de homologação disponível; registrar perfis, evidências e eventuais correções antes da aprovação final.
