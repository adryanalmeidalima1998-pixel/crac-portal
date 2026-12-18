# Integrações e expansão do produto

Estudo de 16/12/2026 para decisão do clube. Orçamentos ilustrativos em moeda de origem, sujeitos à região, impostos, câmbio e renegociação. Nenhum plano foi adquirido. As decisões de produto ficam separadas do aceite operacional.

## Sequência de integrações

Acesse Processos e autorizações → Catálogo de integrações. Os donos abaixo representam áreas propostas. A Presidência deve designar pessoas, suplência e limites de acesso. Cada ficha deve referenciar a documentação oficial, contrato e versão do leiaute, frequência, volumes, custo, limites, retenção, autenticação, falhas e contingência. Guarde somente referências aos segredos.

| Prioridade e fonte | Responsável | Situação atual e contingência | Condição de avanço |
|---|---|---|---|
| 1 · Bancos | Tesouraria | OFX/CSV conferido. Execução no banco | Por conta e entidade, validar extrato de leitura, FITID, períodos sobrepostos e estorno |
| 1 · Fiscal | Contabilidade | XML e conferência de documentos | Homologar emissores, municípios, autorização e tratamento de cancelamentos |
| 1 · Certidões e sanções | Jurídico | Registro de consulta humana e tarefas | Autorizar acesso por órgão e revisar individualmente divergências |
| 2 · Assinaturas | Jurídico | Modelos revisados, coleta fora do portal e importação humana | Escolher evidência e testar em ambiente isolado |
| 2 · Futebol e logística | Supervisão | Agenda, delegação e operação internas | Identificar serviço, obter teste autorizado e comparar rotina descrita abaixo |
| 2 · Base Radar | Executivo | Acervo local autorizado | Definir direitos, identificadores e periodicidade. Sem carga externa nesta versão |
| 2 · Ingresso S.A. | Comercial | Sem API financeira confirmada pelo clube. Relatório por partida | Conferir ingressos, estornos, taxas, sócio e repasses com CNPJ e extrato |
| 2 · Store, FUBEC e Toledo | Comercial | CSV de teste e conciliação humana | Confirmar período, titular, devoluções e leiaute por operador |
| 3 · Redes sociais | Marketing e CRAC TV | Registrar prova de publicação manual | Permissões oficiais por canal, revisão, revogação e limites |
| 3 · Federação e CBF | Supervisão | Relação interna | Conferir inscrições, regulamento, prazos e modelos oficiais |
| 3 · GPS | Fisiologia | Somente arquivos autorizados | Validar dispositivo, amostra, ID, finalidade e acesso restrito |
| A confirmar · CAPT e gestão web | Presidência | Nomes provisórios | Identificar cada plataforma e finalidade antes de procurar fornecedor |

Para cada conector aprovado, iniciar com leitura mínima em ambiente de testes. Validar origem, entidade, assinatura quando pertinente, tipo, tamanho, versão e totais. Associar lote, identificador externo e resumo criptográfico. Colocar divergência em revisão, preservar tentativa e reprocessar apenas falha recuperável. Ensaiar expiração da credencial, demora, falha parcial, repetição e indisponibilidade. Monitorar última sincronização efetiva e idade do dado. Comparar quantidades e centavos com o original antes de liberar a etapa seguinte. Em falha, suspender o conector e usar o fluxo manual com conferência de duplicidade.

A prova local cobre importação sintética, validação de formato, fila persistida, falha, repetição e reprocessamento. Faltam autenticação real, contrato, limites e reconciliação de cada provedor.

## Comparação para assinatura

| Alternativa | Referência comercial e técnica | Teste necessário antes de escolher |
|---|---|---|
| [DocuSign API](https://ecom.docusign.com/pt-BR/plans-and-pricing/developer) | Oferta Starter API consultada de R$ 2.560 anuais e 40 envelopes por mês | Confirmar o que conta como envelope, limites adicionais, autenticação, eventos e prova de conclusão |
| [Adobe Acrobat Sign](https://helpx.adobe.com/br/sign/web/developers/rest-apis/api.html) | Solicitar cotação para API. A [tabela de limites](https://helpx.adobe.com/br/sign/web/system-level-resources/transaction-limits.html) varia por plano. Conferir especialmente 10 MB e 100 páginas nos planos com esses limites | Validar escopos, acesso corporativo, tamanho por conjunto, auditoria e retirada dos documentos |
| [Clicksign](https://www.clicksign.com/preco) | Referência comercial de R$ 69/mês, sujeita a confirmação de API. [Limites publicados](https://developers.clicksign.com/docs/limite-de-requisicoes) de 50 requisições por 10 segundos em produção e 20 no ambiente de teste | Cotar API, franquia, excedentes, evidências adicionais e suporte |
| Assinatura externa aceita pelo clube | Sem API contratada. Custo de pessoal e método escolhido por apurar | Conferência independente do PDF original e evidências. Verificar se o método é aceito para o ato específico |

Exemplo de dimensionamento para dez contratações de quatro instrumentos por mês, cada um enviado separadamente, totalizando 40 envelopes antes de reenvios. Confirmar se é possível agrupar, quem precisa assinar cada instrumento e como tratar recusas e novas versões. Jurídico deve aprovar identificação, representação, consentimento, data, trilha, integridade, testemunhas e preservação. Hash isolado não identifica o signatário. O simulador interno de eventos não recebe tráfego externo.

## Capacidade e custos

- [Vercel](https://vercel.com/pricing) indica referência Pro de US$ 20/mês. Confirmar usuários, franquia, execução, dados, fila, regiões e excedentes. O [limite padrão de requisição e resposta](https://vercel.com/docs/errors/function_payload_too_large) de 4,5 MB pode ser excedido por dois anexos de 3 MiB ou um dossiê ZIP. Não depender de recursos experimentais. A configuração de 8 MB do Next não amplia a infraestrutura.
- [Neon](https://neon.com/pricing) tem referência Launch de US$ 0,106 por CU-h e US$ 0,35 por GB-mês. Com 100 CU-h e 10 GB, a parcela estimada é US$ 14,10/mês. Junto à referência da hospedagem são US$ 34,10/mês, antes de histórico, armazenamento adicional, tráfego, assinaturas, suporte, antivírus e trabalho operacional.
- Para 10 mil arquivos de 1 MiB, reserve pelo menos 9,77 GiB de conteúdo bruto e mais 9,77 GiB para uma cópia integral, além de índices, criptografia, logs, versões e histórico. Meça a carga efetiva. Os anexos no banco impactam armazenamento e restauração.
- Homologar inicialmente servidor Node controlado com PostgreSQL e antivírus local. Validar limite total em proxy, análise de vírus, memória de geração de PDF e exportação. Para grande volume, planejar envio direto a armazenamento privado em quarentena, URLs temporárias, validação e liberação por trabalhador isolado. Não há homologação serverless nesta entrega.
- Para voz, medir suporte e processamento local em português antes de usar microfone. Manter digitação disponível. Qualquer transcrição remota precisa de análise sobre custos por minuto, finalidade e descarte.
- Comparar a logística interna e a eventual plataforma no mesmo jogo em casa e fora. Medir alterações de horário propagadas, tarefas atrasadas, tempo para gerar relações, divergências, operação sem rede, retrabalho e custo total anual. Os resultados externos permanecem em aberto.

## Possível produto futuro

1. Inventariar motor de processos, controle de acesso, conciliação, documentos, comunicação e simulações em separado dos dados e regras do clube. A [relação de dependências](licencas.csv) registra 368 entradas do arquivo de versões, incluindo pacotes opcionais. Conferir avisos e licenças redistribuídas. A fonte Geist traz a licença SIL OFL 1.1 em assets/fonts/LICENSE-Geist.txt.
2. Antes de licenciar, Presidência, desenvolvedor e Jurídico devem definir titularidade do código anterior e das melhorias, cessão ou licença, receitas, confidencialidade, suporte, uso de marcas, direitos sobre modelos e término do contrato. Não há autorização de revenda implícita. Segregar fotos, escudo, minutas, dados financeiros, médicos e esportivos, dados de provedores e planilhas históricas.
3. Se houver autorização, criar projeto demonstrativo com dados fictícios e identidade visual própria. Testar isolamento entre organizações em consultas, arquivos, cache, sessões, chaves, integrações, auditoria e restauração. Usar credenciais próprias por instalação. Manter operação pessoal, OAB e escritório fora do ERP do clube.
