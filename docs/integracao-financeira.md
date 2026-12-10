# Integração com o sistema financeiro oficial

Situação: **pendente de decisão do clube** (pendência `integracao_financeira` em Configurações).

Enquanto não houver decisão, a gravação de títulos (incluir, baixar, estornar, cancelar e alterar) fica
**desligada em produção**. A consulta funciona. Em desenvolvimento e nos testes a gravação funciona normalmente.
Para ligar em produção, depois da decisão: variável `FIN_TITULOS_GRAVACAO=ativo` no projeto da Vercel.

## Perguntas para o clube

1. O clube usa hoje algum sistema financeiro ou contábil oficial (ERP, sistema do contador, planilha do escritório)?
2. Quem é a fonte oficial dos pagamentos: o banco, o contador ou o portal?
3. O portal deve:
   - (a) ser o sistema oficial de contas a pagar e a receber, com o contador recebendo exportações;
   - (b) enviar os títulos para o sistema oficial (o portal lança, o oficial paga); ou
   - (c) só receber os dados do sistema oficial (o portal consulta e analisa)?
4. Em (b) ou (c): o sistema oficial tem API, importação de arquivo (CSV/OFX/XML) ou só relatório?
5. Qual o plano de contas e os centros de custo do contador, para casar com as naturezas e centros do portal?
6. A CRAC Propriedades tem CNPJ e contabilidade próprios (pendência `entidade_crac_propriedades`)?

## Como o portal está preparado

- Todo título tem `entidade_id`, `parceiro_id`, `natureza_id`, `centro_custo_id`, `competencia`, parcelas com
  vencimento e `origem_tipo`/`origem_id`/`origem_descricao` (referência ao documento de origem).
- Toda baixa gera um lançamento realizado no caixa (`lancamentos.origem = 'baixa_titulo'`, `origem_id` = baixa).
  O estorno cancela esse lançamento e mantém a baixa marcada como estornada.
- Inclusão e baixa usam `chave_envio` única: reenviar o mesmo formulário não duplica.
- Toda alteração de status ou saldo vai para `auditoria` com usuário, data, ação e número do documento.

Ponto de integração sugerido: um módulo `src/server/finance/integracao.ts` com `enviarTitulo`, `enviarBaixa`
e `estornarBaixa` chamados depois da transação local, com fila de reenvio em caso de falha. Só será escrito
depois da resposta às perguntas acima, para não inventar formato de arquivo ou API.
