# Financeiro gerencial (Etapa 12)

## Telas

| Tela | Rota | Quem vê |
| --- | --- | --- |
| Painel (bloco "Compromissos em aberto") | /financeiro | admin, presidência, financeiro |
| Lançamentos | /lancamentos | área Financeiro (sem mudança) |
| Fluxo de caixa | /fluxo-de-caixa | fin.gerencial ver |
| Orçamento por centro de custo | /financeiro/orcamento | ver: admin, presidência, financeiro; lançar: admin e presidência |
| Conciliação bancária | /financeiro/conciliacao | ver: idem; conciliar: admin, presidência, financeiro |
| Custos por centro (folha agregada) | /financeiro/custos | ver; ligar grupo da folha: admin e presidência |
| Folha (detalhe por pessoa) | /folha | área Financeiro (restrito, sem mudança) |
| Relatório gerencial em Excel | /api/financeiro/gerencial?de=&ate=&entidade=&centro= | fin.gerencial ver |

## Fonte oficial e reaproveitamento

O portal não grava uma segunda cópia dos valores. Tudo sai das origens já existentes:

- Compras: pedidos aprovados ou enviados (cmp_pedidos) com o rateio por centro de custo.
- Recebimento: documentos fiscais e o título gerado (fin_documentos_fiscais, fin_titulos com origem documento_fiscal).
- Jurídico e Comercial: títulos de contratos e patrocínios (fin_titulos com origem contrato ou patrocínio).
- Baixas de títulos (fin_baixas), pelo valor que saiu do caixa (valor + juros + multa - desconto).
- Lançamentos da planilha ou manuais (lancamentos com origem nula).

A decisão sobre o sistema financeiro oficial do clube continua registrada em docs/integracao-financeira.md
(pendência integracao_financeira). Em produção a gravação de títulos segue bloqueada até essa decisão.

## Sem contagem dupla

Cada real de despesa está em um estágio só:

1. **Pedido a faturar**: total do pedido menos o valor das notas já recebidas contra ele.
2. **Nota sem título**: nota recebida cujo título está pendente.
3. **Título em aberto**: saldo da parcela (valor menos baixas não estornadas).
4. **Previsto da planilha**: lançamento previsto sem título.
5. **Realizado**: baixa de título ou lançamento realizado sem título.

O lançamento que a baixa gera (origem baixa_titulo) não é somado de novo. Pedidos e títulos de compra são
repartidos pelos centros de custo do rateio do pedido, sem perder centavo.

Comprometido = estágios 1 a 4. Orçamento: orçado - comprometido - realizado, por centro, natureza e competência.

## Fluxo de caixa

- Realizado pela data de pagamento ou recebimento (baixa ou lançamento realizado).
- Previsto pelo vencimento das parcelas em aberto e dos previstos da planilha.
- O que venceu e não foi pago aparece no mês atual como vencido.
- Pedidos e notas sem título não têm data: ficam em "Compromissos sem data".

## Conciliação

Extrato em OFX ou CSV (Data, Descrição/Histórico, Valor). Arquivo repetido é recusado (hash por conta) e linha
repetida em extratos sobrepostos é ignorada (FITID ou data+valor+descrição). Concilia sozinho só quando há um
único lançamento realizado da mesma conta com o mesmo valor e data até 3 dias; o resto é manual, com
"deixar fora" exigindo motivo. Tudo auditado. Fonte bancária definitiva: pendência fonte_bancaria.

## Emissão fiscal (decisão em aberto)

Registrada como pendência emissao_fiscal: o portal não emite nota fiscal. Até o clube decidir entre contador,
NFS-e da prefeitura ou emissor integrado, o número da nota emitida vai no campo documento do título a receber.
