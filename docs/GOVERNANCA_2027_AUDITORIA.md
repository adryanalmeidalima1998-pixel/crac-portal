# Auditoria funcional e técnica — Governança 2027 (Etapas 1–3)
**Base auditada**: main c6f692e671d11ab3cb0ff3d61939c55bacf1b906, Vercel READY no início do trabalho. Banco de produção consultado apenas em agregados: 1 entidade, 0 contas, 0 lançamentos importados, 0 lançamentos sem conta, 0 linhas de orçamento, 2 temporadas e 30 migrações aplicadas. Isso não prova inexistência de histórico em outras tabelas. O flag FIN_TITULOS_GRAVACAO não constava na configuração de produção; não foi alterado. O exercício de 2026 permanece histórico; não há orçamento 2027 aprovado presumido. A migração 025 define os intervalos esportivos existentes (novembro a outubro por padrão histórico); a reunião indica pré-temporada em dezembro. Não mude intervalos sem decisão formal; finance/temporadas.ts usa exercício civil janeiro–dezembro.

## Escopo de evidências
Códigos: D1 fluxo compras; D2 fluxo pessoal; D3 fluxo reembolsos; D4 dados bancários; D5 pré-contrato; D6 contrato trabalho; D7 direito imagem; D8 auxílios/indenizações; D9 recibos; D10 papel timbrado; A1 foto financeiro/compras, A2 foto compliance/departamentos, A3 foto remuneração; R reunião. A planilha passada é referência histórica, não orçamento da temporada nova. Todos os dez documentos e três anotações estão contemplados nas linhas abaixo. Números da reunião são exemplos. Não versionar os documentos privados originais no Git.

**Legenda**: I = implementado no código, teste unitário ou teste histórico documentado; P = parcial (não homologado em operação); F = faltante; E = integração externa; D = decisão do clube; J = revisão jurídica/contábil. Rotas, serviços, tabelas e testes são evidência do estado auditado; não certificam execução real em produção. As novas entregas das Etapas 1–3 são descritas depois da matriz.

| ID / fonte | Requisito | Estado inicial | Rota; tabelas; serviço; perfil/responsável; testes existentes |
|---|---|---|---|
| 01 D4/A1/R | CNPJs Associação, SAF, Store; Propriedades ainda a definir | P/D | /configuracoes/entidades; entidades, usuario_entidades; cadastros/entidades; admin, Presidência; configuracao.db |
| 02 D4/A1/R | Múltiplas contas, banco, saldo e titularidade | P/D | /financeiro/conciliacao; contas, fin_extratos; finance/orcamento; financeiro; gerencial.db |
| 03 R | Sistema financeiro oficial, corte histórico, importação conferida | P/D | /importar, /importacoes; importacoes, lancamentos; finance/importar; financeiro; importacao, titulos.db |
| 04 R | Exercício, competência e temporada | I/P/D | /configuracoes/temporadas; cfg_temporadas; configuracao, finance/temporadas; admin/pres/executivo; configuracao.db |
| 05 A1/R | Orçamento de 2027, centro/natureza | P/D | /financeiro/orcamento; fin_orcamento, historico; finance/orcamento; presidência; gerencial.db |
| 06 D1/D2/D3/A1/R | Fonte própria/pública, conta vinculada, rubrica e instrumento | F/D/J | /financeiro/orcamento (base); entidades, contas, fin_orcamento; finance/gerencial; jurídico/contabilidade; gerencial |
| 07 R | Plano, metas, cronograma, aditivo, devolução, prestação | F/D/J | /relatorios/consolidado (base); fin_orcamento, fin_extratos; relatorios-clube; presidência/fin; gerencial.db |
| 08 D1/A1/R | Requisição com objeto, quantidade, setor, finalidade, estimativa | I/P | /compras/requisicoes; cmp_requisicoes; compras/requisicoes; solicitante; requisicoes.db |
| 09 D1/A1/R | 2/3 cotações, evidências e exceções | P/D | /compras/pedidos; cmp_cotacoes, cmp_parametros; compras/pedidos; compras; pedidos.db |
| 10 D1/A1/R | DDL 15/20, prazo e alçada antes de NF/pedido | P/D | /configuracoes/alcadas, /compras/pedidos; cmp_alcadas, cmp_pedidos; compras/pedidos; presidência/tesoureiro designado; pedidos/requisicoes.db |
| 11 D1/A2/R | Fornecedor, itens oferecidos, pré-cadastro online | P/F | /financeiro/parceiros; parceiros; cadastros; compras; integrado.e2e |
| 12 D1/A2/R | Certidões, CNPJ ativo, sanções, integridade | F/E/D/J | /financeiro/parceiros; parceiros; cadastros; jurídico/compliance; sem suíte específica |
| 13 D1/D2/D3/R | Nota/recibo, XML/PDF/foto, retenção e guia | P/F/J | /compras/pedidos/[id]/receber; fin_documentos_fiscais, cmp_recebimentos; compras/recebimentos; financeiro/estoque; recebimento.db |
| 14 D1/D2/D3/D4/R | Pagamento beneficiário, Pix CNPJ/CPF, conta divergente, comprovação | P/E/D | /financeiro/titulos/[id]; fin_titulos, fin_baixas, contas; finance/titulos; financeiro; titulos.db |
| 15 D3/R | Reembolso excepcional, dez dias, dupla autorização | F/D | /financeiro/titulos (base); fin_titulos; finance/titulos; presidência/tesoureiro; titulos.db (base) |
| 16 A1/R | Regularidade fiscal do clube e certidões prospectivas | F/E/J | /configuracoes; pendencias_configuracao; cadastros; financeiro/jurídico; configuracao.db |
| 17 R | Prestação, diligência, próxima parcela, relatório por fonte | F/D/J | /relatorios/consolidado, /financeiro/executivo; fin_orcamento, fin_titulos; relatorios-clube; presidência; financeiro-executivo |
| 18 A3/D5/D6/D7/D8/R | Composição remuneração, FGTS, TEF, imagem, auxílios, premiações | P/D/J | /futebol/montagem, /folha; fut_montagem_vagas, folha_itens; futebol/montagem, folha/edicao; presidência/executivo/contabilidade; montagem, folha |
| 19 D5/D6/D7/D8/D10/R | Pré-contrato, trabalho, imagem, indenizações; minutas oficiais versionadas | P/D/J | /juridico/modelos, /juridico/minutas; jur_modelos, jur_versoes, jur_contratos; juridico/documentos; jurídico; contratos.db |
| 20 D5–D10/R | Assinatura remota, documento imutável e remessa | P/E/J | /juridico/contratos; jur_anexos, jur_historico; juridico/contratos; jurídico/presidência; contratos |
| 21 D2/D6/R | Ficha admissão CLT/PJ/PF, vínculo formal, documentos e desligamento | P/D/J | /rh, /rh/[id]; rh_colaboradores, rh_vinculos, rh_documentos; rh; RH; rh-comunicacao.db |
| 22 D2/D9/D10/R | Folha por competência, recibo por beneficiário após baixa | P/D/J | /folha, /relatorios/folha; folha_meses, folha_itens; folha/edicao; fin; folha, edicao |
| 23 A3/R | Custo total por vaga, teto, 90/95/100% como exemplos, proposta | P/D | /futebol/montagem; fut_montagens, fut_montagem_vagas; futebol/montagem; executivo/pres; montagem.db |
| 24 R | Autonomia de Guilherme, visibilidade de valores e contratos | P/D | /futebol/profissional, /futebol/atletas/[id], /operacao; squad, fut_vinculos; permissoes/ficha-360; executivo/pres; ficha-atleta-360, dm-consulta |
| 25 R | Atleta 360, minutos, saúde, alojamento, custos reais | I/P | /futebol/atletas/[id]; squad, fut_jogo_atletas, folha_itens, dm_*, nut_producao_atletas; futebol/ficha-360; papéis; ficha-atleta-360 |
| 26 A2/R | Departamentos distintos, manutenção Arena/CT, Store separada | P/D | /configuracoes/centros-de-custo; centros_custo, entidades; cadastros; admin/pres; configuracao.db |
| 27 A2/R | Inventário, farmácia, consumo e permissão, custo estoque | I/P/D | /estoque/gestao, /dm/materiais; est_*; almoxarifado, estoque; saúde/estoque; almoxarifado.db, estoque |
| 28 R | Imóveis, locações, bens, etiquetas, foto, manutenção, valor contábil | P/D/J | /patrimonio/bens, /patrimonio/imoveis; pat_bens, pat_imoveis, pat_bem_movimentos; patrimonio/bens; administrativo; patrimonio.db |
| 29 R | RH entrega/devolução de telefone/tablet e controle institucional | P/F/D | /rh, /patrimonio/bens; rh_vinculos, pat_bem_movimentos; rh/patrimonio; administrativo; rh-comunicacao.db |
| 30 R | Controle de presença proporcional; não integrar vigilância urbana | D/J | /rh (base); rh_escalas; rh; jurídico/RH; sem teste específico |
| 31 R | Programação semanal, logística, federação/imprensa, PDF | I/P/E | /futebol, /operacao; fut_jogos, fut_sessoes, op_jogos, op_jogo_tarefas; operacao-jogos; executivo/comissão; central-operacao.db |
| 32 R | Sistema logístico externo, acesso temporário e integração | E/D | /operacao (destino); op_jogos; operacao-jogos; TI/executivo; central-operacao (base) |
| 33 R | Urgência, seguro, despesa e fonte disponível | P/F/D | /dm, /financeiro; dm_cases, fin_titulos; saude/finance; saúde/pres; tratamentos.db |
| 34 R | Cardápio, porções, demanda de compra por texto/voz | P/E | /nutricao/cozinha, /inteligencia; nut_*, est_*; nutricao/cardapios, assistente; nutrição/cozinha; nutricao.db, assistente-crac |
| 35 A2/R | Permuta (publicidade/produto), caixa/estoque separados | F/D/J | /comercial, /estoque; com_oportunidades, com_contrapartidas; comercial/crm; comercial/contabilidade; crm.db (base) |
| 36 A2/R | Propostas comerciais, catálogo, 3–5 pacotes, Media Kit | P/D | /comercial/funil; com_propostas, com_contrapartidas; comercial/crm; comercial; crm.db |
| 37 A2/R | Marketing/CRAC TV separados, aprovação de conteúdo | P/D/E | /comercial/comunicacao; com_conteudos, com_conteudo_anexos; comunicacao; comercial/pres; rh-comunicacao.db |
| 38 R | Press kit e escalação, foto oficial/provisória autorizada | P/D | /elenco/fotos, /operacao; squad, op_jogo_documentos; futebol/operacao-jogos; comissão/marketing; central-operacao |
| 39 R | Store/FUBEC/Toledo e Ingresso S.A., vendas e repasses | E/D | /comercial (base); com_importacoes; comercial/crm; financeiro/TI; crm |
| 40 R | Home diretoria, alertas, aprovação e notificação ao responsável | I/P | /, /aprovacoes; pendencias_configuracao, históricos nativos; central-decisoes, pendencias, painel-presidencia; presidência; painel-presidencia, central-operacao |
| 41 R | Sugestões internas, triagem por admin | F | /inteligencia (feedback existente, não chamado); ia_eventos; assistente/aprendizado; admin; assistente-crac (base) |
| 42 R | Assistente para mercado e orçamento, fonte Base Radar | P/E/D | /inteligencia, /scouting/base-radar; ia_*, scouting; inteligencia/base-radar; executivo/pres; assistente-execucao, scouting |
| 43 R | LGPD, isolamento, celular/tablet, exportações | P/D | /configuracoes/permissoes, PWA; usuarios/sessoes/usuario_entidades; auth/permissoes; TI/jurídico; rotas-login, configuracao.db |
| 44 R | Evolução produto, consultoria, marca, escritório separado | D | fora da operação; nenhuma tabela nova; presidência/jurídico/TI; não aplicável |

## Entregas novas e limites
- 036: catálogo de decisões formais (30 chaves cobertas pela reunião), versões aprovadas/pendentes com evidência, vigência e prazo. Anotação legada não aprova decisão gerenciada. Central aponta para Configurações. Não liga flags.
- 037: cadastro jurídico adicional, CNPJ alfanumérico (12 caracteres e 2 DVs), duas entidades inativas e conta placeholder Store inativa; não gravar número bancário, saldo ou CNPJ do documento por migração. Procedimento autenticado de leitura do Word, transcrição manual opcional, prévia e confirmação em Financeiro > Contas bancárias; origem da comprovação é referência documental interna, não verificação automática por banco. Centros legados mantêm IDs, departamentos e mapeamento prospectivo com histórico. Lançamentos sem identificação permanecem sem entidade. A tela executiva usa escopo por entidade; telas legadas globais só abrem a quem acessa todo o conjunto operacional, e dados sem classificação fiscal exigem saneamento. Transferência interentidade ainda não autorizada: não criar receita extra nem compensação automática.
- 038: fontes, instrumentos, cronograma, rubricas, aditivos, rateios vinculados às origens e distribuição das baixas. Classificação precede aprovação do pedido e pagamento de título; validações de conta/centro/natureza/beneficiário/vigência e teto; pagamentos vinculados sem juros/descontos enquanto política fiscal não aprovada. Conta de fomento não recebe lançamento manual. Baixa/estorno seguem registros canônicos. A previsão/reserva de rascunho é separada do compromisso; a nota de pedido não cria novo rateio de despesa. Extrato importado conciliado é confrontado ao movimento classificado; não presume cobertura integral. Fonte pública só é encerrada após regularização/restituição e conciliação. Sem API e sem execução financeira real. Revisão de rubricas existentes exige ato e aditivo, sem modificar orçamento original.
- Permissões e fluxos clínico, futebol, comercial, jurídico e estoque que já existem permanecem; novos perfis dependem da matriz acordada.
- Pendências para fases futuras: recebimento OCR, documentos de prova privados anexados a cada fonte/conta (hoje referência manual ao original), validação automática de certidões e titularidade, transferências interentidades com eliminação validada, exportação formal de prestação, política fiscal real e automações externas. A fonte não se torna oficialmente homologada pelo simples cadastro.

## Roteiro de saneamento e corte
1. Obter decisão formal D03 e data/competência de corte, confirmar entidade de cada documento e conta. Guardar planilhas originais privadas e hash; obter total por conta/competência/natureza, inclusive saldo inicial, pendentes e baixas.
2. Fazer prévia em ambiente de teste, identificar duplicidade pelo ID/hash; entradas sem documento ou titularidade são exceções para revisão, não mapeamento por nome. Separar exercício civil de temporada e arquivos históricos/demonstração. Nenhuma importação real está autorizada implicitamente por este plano.
3. Aprovar mapeamentos vigentes e confirmar titularidade das contas. Reconciliar quantidade de linhas, bruto de receitas/despesas, saldo de parcelas, baixas e extrato por conta; diferenças ficam registradas e não são escondidas.
4. Somente com autorização registrar lote novo idempotente, com origem e competência. Não apagar nem sobrescrever 2026. Reconciliar novamente e documentar responsável; iniciar fluxo 2027 no mês acordado.
5. Rollback de aplicativo: reverter deployment para versão anterior, não apagar colunas/tabelas aditivas ou registros de decisões. Se operação de fonte tiver sido lançada, estorno/correção controlado no domínio, preservar evidências. Migrations e backup/ramo de homologação antes de produção. Flag financeiro continua desligado até autorização própria.

## Validação
Veja docs/GOVERNANCA_2027_TESTES.md (registrado após execução). Realizar homologação física em Android/iPhone/tablet e validação pelos responsáveis; testes locais/sintéticos não comprovam que a Contabilidade/Jurídico aprovou políticas.
