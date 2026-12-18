# CRAC | Recursos e habilitação de fornecedores

Versão de homologação · 15/12/2026

## Onde começar

| Local | O que conferir |
| --- | --- |
| Financeiro → Fontes de recursos, em `/financeiro/fontes` | Fontes, instrumentos, rubricas, cronograma, aditivos, classificação, adiantamento, encerramento e CSV |
| Compras → Habilitação, em `/compras/fornecedores` | Protocolos, documentos privados, tarefas manuais, decisões e regras |
| Forneça para o CRAC, em `/forneca` | Pré-cadastro, acompanhamento por código privado e envio de arquivos |
| Guia de verificação em `docs/TESTES_ETAPAS_3_4.md` | Resultados, cenários e comandos para repetir a verificação |

## Implantação

1. Faça uma cópia de recuperação e valide em um ramo separado do banco. Instale com `npm ci`. A base deve incluir as etapas 1 e 2 e as migrações anteriores do projeto.
2. Defina `DATABASE_URL` para a base de homologação. Execute `node --import tsx scripts/migrate.ts`. O migrador aplica os arquivos pendentes em ordem. As migrações 041 a 044 dependem da 038 e preservam os documentos financeiros existentes.
3. Confirme a entidade titular, os usuários e respectivos vínculos, a conta, a data e o saldo inicial conferido, o centro de custo e a natureza financeira padrão de compras. Para homologar, use somente dados simulados. Os arquivos de teste não fazem parte das migrações.
4. Configure os parâmetros abaixo no servidor, execute `npm run build` e `npm start`. Confira as rotas com os perfis do clube. A configuração de gravação financeira em produção permanece como estava. A ativação depende da decisão sobre o sistema oficial.
5. Antes de abrir o canal, aprove o aviso de privacidade, o contato, os prazos de retenção e descarte, as pessoas autorizadas e as regras por contratação. Use HTTPS. Valide também a recuperação das chaves e o procedimento de tratamento de anexos.

| Variável | Uso |
| --- | --- |
| `FORNECA_ENTIDADE` | UUID de uma entidade ativa. Cada implantação do formulário público recebe para uma entidade configurada pelo servidor. |
| `FORNECA_PRIVACIDADE` | E-mail ou canal institucional para exercício de direitos. |
| `FORNECA_CHAVE` | 64 caracteres hexadecimais aleatórios. Gere com `openssl rand -hex 32` e guarde em cofre, separado do banco. Não use prefixo público. A troca sem recifrar o acervo torna os originais ilegíveis. |
| `FORNECA_PF` | Habilite com `sim` somente se o clube admitir CPF. Por padrão aceita CNPJ. |

Sem os três primeiros parâmetros o formulário fica fechado. Uma entidade inativa não recebe inscrições. A chave é necessária também para consultar anexos internos e dados bancários. Não coloque segredos no ZIP, em logs ou no repositório.

## Recurso, compromisso e caixa

1. Abra a fonte em rascunho. Em fomento, informe o instrumento e a referência ao documento aprovado. A vigência e a conta são as da fonte. A validação jurídica do fundamento e a aprovação externa são humanas. Registre a cláusula e o perfil autorizado a lançar alterações. O registro de competência fica fixo.
2. Crie as rubricas pelos valores documentados. Defina programa, tipo de gasto, vigência, natureza, centro, tipos de origem e, se necessário, ID exato do beneficiário. As sugestões são editáveis. Registre o cronograma e só então ative o instrumento. No fomento, o orçamento original precisa fechar com o termo. O orçamento geral do centro e natureza aparece como referência compartilhada e não deve ser somado uma vez por rubrica.
3. Classifique o pedido antes da aprovação. Para títulos avulsos ou de contrato, classifique antes da primeira baixa. A origem recebe um programa e um tipo de gasto informados a partir do documento. O servidor verifica as rubricas de todas as linhas. Uma despesa com finalidades diferentes deve ser segregada na origem. Nomes semelhantes não substituem o identificador do beneficiário. Revise rubricas históricas sem programa e gasto antes de novos usos. Nenhum programa foi inferido para elas.
4. Vincule o título a receber como liberação ou rendimento. Só a baixa acrescenta dinheiro. A rubrica de caixa é opcional e deve refletir a destinação documentada. Caixa reservado a uma rubrica não financia outra. Entradas sem rubrica entram na disponibilidade comum da fonte. A verificação acumula saldos por data, inclusive após estornos retroativos. A coluna conciliada da rubrica mostra movimento líquido atribuído, enquanto o extrato integral fica no nível da conta exclusiva. Não some uma linha total de fonte com suas rubricas.
5. Para antecipação, abra um título único para um pedido aprovado e classificado, antes da primeira nota. Informe limite, vencimento e autorização. Use baixas parciais. O máximo acumulado é o maior entre limite autorizado e faturamento acumulado. As notas se vinculam ao título existente. Sem antecipação, cada nota mantém suas parcelas normais. Registre estornos na origem. Regularize conciliações antes de estornar e cancele o título antecipado antes do pedido.
6. Registre aditivos e remanejamentos com ato, data, motivo e perfil previsto. O histórico recebe versão e autor. O fluxo não admite dispensa livre de elegibilidade ou transferência entre programas. Alterações que exijam outro objeto ou autoridade precisam de nova formalização. Baixas rateadas com juros, multa ou desconto exigem política específica e continuam bloqueadas.
7. Use restituição em um título a pagar, indicando a rubrica quando a verba for carimbada. Antes de encerrar, confira os compromissos e o saldo vinculado. No fomento, confira também a cobertura integral do extrato, todas as conciliações e o saldo final. Não lance despesas artificiais para consumir saldo.

## Habilitação e revisão

- **Compras** confirma por canal independente o contato do representante, registra a evidência da confirmação, revisa os originais e prepara solicitações em rascunho. Não há disparo automático. O protocolo possui código secreto de 256 bits, exibido ao fornecedor. O servidor guarda seu hash. A consulta pública não exibe cadastros, pareceres, contas ou arquivos.
- **Administrador e Presidência** também registram a matriz aprovada, verificam a titularidade bancária e decidem a habilitação. A decisão registra critério, documento, autor, data e validade. O cadastro existente mantém o ID e os contatos. Apenas o papel de fornecedor é acrescentado, se necessário. Dados enviados externamente ficam no protocolo. Para trocar a conta, abra novo protocolo e confira o documento do titular e o comprovante.
- **Matriz**. Cada regra vigente exige habilitação válida e os itens selecionados. Regras de escopo coincidente se acumulam. Configure as etapas aplicáveis de cotação, escolha, autorização e pagamento. A classificação posterior do pedido revalida cotações e escolha com a fonte identificada. Um título sem pedido usa a modalidade direta. A falta de uma certidão não gera proibição geral. A declaração de regularidade é um item próprio para os fluxos em que for admitida.
- **Consultas manuais**. O quadro do protocolo mostra itens a conferir, links, última consulta e validade. Os portais estadual e municipal indicados são referências para Goiás e Catalão. Use a jurisdição pertinente. Registre indisponibilidade ou incerteza como tal. A situação cadastral ativa não substitui regularidade fiscal. Anexe a evidência e informe protocolo, data real, prazo de validade ou revisão, fonte e conclusão. Uma revisão favorável de sanções é específica para a regra analisada. Não conclua vínculo ou irregularidade por nome. Não há integração automática com bases governamentais nesta entrega.
- **Anexos**. O canal aceita até 12 arquivos externos por protocolo, cada um com até 3 MB, em PDF, PNG ou JPEG. São verificados tipo, assinatura inicial e tamanho. Originais e dados bancários são cifrados com AES-256-GCM no servidor. O download exige sessão, perfil e entidade, confere SHA-256 e registra auditoria. A validação de formato não substitui análise antimalware. Os campos cadastrais ficam no PostgreSQL com acesso controlado pela aplicação.
- **Prevenção de abuso**. Há campo antirrobô, limites horários globais, por e-mail, documento e endereço informado pela infraestrutura da Vercel. Fora dela o limite de origem é compartilhado. Confirme o comportamento do proxy no ambiente de destino. A comunicação com o fornecedor e a conferência da titularidade permanecem humanas.

## Consultas de referência

- [Receita Federal · situação cadastral](https://solucoes.receita.fazenda.gov.br/Servicos/cnpjreva/Cnpjreva_S.aspx)
- [Regularidade fiscal federal](https://www.gov.br/pt-br/servicos/emitir-certidao-de-regularidade-fiscal)
- [CAIXA · regularidade do empregador](https://consulta-crf.caixa.gov.br/consultacrf/pages/consultaEmpregador.jsf)
- [TST · certidão trabalhista](https://cndt-certidao.tst.jus.br/)
- [Portal da Transparência · sanções](https://portaldatransparencia.gov.br/sancoes/consulta)
