# Homologação local das etapas 3 e 4

Em 15/12/2026, a compilação Next.js e a verificação de tipos passaram. A suíte em PostgreSQL local teve 396 testes aprovados em 56 arquivos, nenhuma falha e uma comparação ignorada. A comparação de scouting exige o código externo Athraven, ausente no ZIP. Nenhuma base externa foi acessada pelos cenários de teste.

## Evidências sintéticas

| Cenário | Resultado conferido |
| --- | --- |
| Duas fontes, dois termos, nota parcial, baixa, estorno e restituição | R$ 700,00 liberados, R$ 100,00 devolvidos e R$ 600,00 nos movimentos da fonte, no caixa e no extrato. Após estorno, o compromisso voltou a R$ 500,00. |
| Remanejamento autorizado | R$ 700,00 e R$ 300,00 passaram a R$ 750,00 e R$ 250,00, preservando o orçamento original. Fonte de outra entidade e conta incompatível foram recusadas. |
| Adiantamento e faturamento parcial | Pedido de R$ 100,00, crédito parcial de R$ 60,01, pagamentos de R$ 20,00 e R$ 29,99. O saldo vinculado foi R$ 10,02. Os R$ 49,99 realizados mais R$ 50,01 comprometidos fecham em R$ 100,00. |
| Destinação entre programas | Duas rubricas, mesma natureza e centro. R$ 10,03 de caixa da Base não financiaram o Profissional. O remanejamento entre programas foi recusado. |
| Pré-cadastro | CNPJ alfanumérico normalizado, duplicidade identificada, cadastro existente preservado, código inválido recusado e envio bloqueado antes da confirmação. |
| Integridade | A certidão vencida, a falha de consulta e a sanção sob revisão impediram o avanço quando exigidas. A certidão federal positiva com efeitos de negativa foi aceita. A troca de conta sem nova validação foi recusada. |
| Pagamento com fornecedor pendente | O serviço de baixa recusou a operação sob regra obrigatória. Nenhuma baixa foi persistida. |

O teste em Chromium local cobriu o formulário a 375 px, acompanhamento por código, fila interna, confirmação de contato, upload privado, download idêntico por usuário autorizado e resposta 404 sem sessão. O painel de fontes foi aberto em 390 e 1280 px. A exportação CSV respondeu com sucesso. A revisão visual não cobriu todos os perfis e navegadores do clube.

## Repetir os testes específicos

Use um banco PostgreSQL local descartável sem dados reais. Os testes criam registros, alteram parâmetros e usam um cenário SQL sintético. Não execute as fixtures em produção.

```bash
npm ci
export DATABASE_URL='postgresql://USUARIO:SENHA@127.0.0.1:5432/crac_testes'
node --import tsx scripts/migrate.ts
TEST_DATABASE_URL="$DATABASE_URL" npm test -- --maxWorkers=1 tests/governanca-fornecedores.db.test.ts tests/governanca-2027.test.ts
npm run typecheck
npm run build
```

Para a suíte completa, use dois bancos locais descartáveis migrados e separados, em TEST_DATABASE_URL e E2E_DATABASE_URL. O primeiro precisa de natureza de despesa padrão em Compras. No segundo, prepare os usuários simulados de tests/integrado.e2e.test.ts vinculados ao CRAC, centro de custo de alimentação, fornecedor fictício, regras para pedido direto, natureza de despesa e tipo de patrocínio com ativação na assinatura, centro e natureza de receita. Execute `npm test -- --maxWorkers=1`. Dois testes preexistentes tiveram ajustes de preparação. A conta fictícia recebeu verificação e referência de saldo, e a requisição de partida passou a ser criada por perfil administrativo autorizado.

Os resultados demonstram os cenários locais. A conferência do extrato bancário real, dos atos, dos usuários responsáveis, do ambiente publicado e da política de privacidade permanece com o clube.
