# Goiano 2027 · R3

## Entrega e conferência

O fluxo Portal CRAC no GitHub usa PostgreSQL descartável para migrações, tipos, testes e compilação. A Vercel recebe o código via Git. Confirme o isolamento de DATABASE_URL e das variáveis de migração em relação à produção. Mantenha FIN_TITULOS_GRAVACAO sob aprovação. Confirme as migrações 060 e 061 antes de usar os estudos ou conceder novos perfis. As prévias não executam migrações automaticamente. Não envie lotes privados nem arquivos de ambiente ao Git.

## Catálogo e vendas

No Comercial, abra Propriedades e TV e selecione a entidade titular. O Comercial ou a Administração importa CRAC_Onda_Azul_2027.json. O portal confere o hash dos bytes originais e preserva os códigos da planilha. Importar novamente não sobrescreve posições. A planilha tem grupos cuja contagem diverge das linhas, inclusive H15, H46, H93, H133 e H227. A célula I15 cobre E15 a E37 e exclui E38 a E45. A soma por item independe das metas. Confira local, vigência e disponibilidade antes da reserva. A taxa de pintura é separada. As minutas são referências, sem assinatura ou venda presumida. A página 21 do projeto da TV se refere à cota fundador de 2026.

Use o funil para registrar empresa, vendedor responsável e oportunidade. Para TV, abra uma unidade com código exclusivo por entrega confirmada. Selecione o espaço para preparar uma proposta, informe a quantidade 1, registre a decisão independente e vincule o contrato assinado e a proposta aceita. O painel identifica o responsável atual pela oportunidade. A R3 utiliza um contrato por unidade da campanha. Para contratos que agrupam vários espaços, aguarde a distribuição aprovada do valor antes de lançar. A permuta do catálogo exige a venda correspondente e o parecer no fluxo do Financeiro. Valide o valor monetário antes de emitir título. Baixas de títulos de recebimento excluem estornos e não são saldo bancário conciliado.

## Ensaio interno até 31/03/2027

Aguarde documentação, autorização, formato oficial e exportação de teste sem dados pessoais. Registre o canal Operação esportiva · piloto no catálogo de integrações. A Presidência autoriza o teste isolado. Em Operação ou Fisiologia, abra Piloto. A tela usa POST /api/piloto/v1 com sessão interna, mesma origem e JSON de até 32 KiB. A primeira chamada confere e devolve um hash. A segunda repete o corpo com o hash em X-Confirmar. O protocolo guarda resumo, identificação da origem por hash e versão. Repetições idênticas da última versão devolvem o mesmo protocolo. A correção deve incrementar revisao, mantendo jogo e externo. A aprovação da escalação, a publicação do press kit e o GPS continuam nos fluxos próprios.

Exemplo interno sintético de conferência de metadados do press kit. Substitua os identificadores e a data pelos da agenda de teste.

```json
{"tipo":"imprensa","entidade":"46379450-d957-40dc-8b6a-a69c403aa30a","jogo":"229dcc5a-62b4-4b4e-966a-c3b7d41ef124","data":"2027-01-15","externo":"jogo01","revisao":1,"formato":"pdf","paginas":4}
```

Para fisiologia substitua tipo por fisiologia e formato e paginas por sessoes e participantes, ambos números inteiros. Somente contagens. Para escalacao use lista com 11 titulares e eventuais reservas. Cada registro contém atleta (ID inteiro interno com vínculo válido), camisa e papel (titular ou reserva). O piloto aceita apenas um registro por tipo e partida, com revisões. O formato externo depende do fornecedor.

## Banco em produção

Somente Production com MIGRAR_NO_BUILD=1 pode aplicar migrações no build. Valide o banco do clube e configure MIGRAR_DB_HOST com o nome de host exato de DATABASE_URL, preservando eventuais sufixos do provedor. Omita porta, usuário, senha, protocolo e caminho. Faça nova implantação após ajustar. Não compartilhe a conexão nem a inclua no Git.

Se o host autorizado faltar ou divergir, o código pode ser publicado com um aviso e as migrações ficam suspensas. Verifique o log e a disponibilidade de Estudos e Rotina antes de importar. Uma conexão inválida ou ambígua com a migração habilitada, ou uma falha ao aplicar a migração, impede a publicação.
