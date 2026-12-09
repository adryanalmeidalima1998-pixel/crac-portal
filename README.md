# Portal de Gestão do CRAC

Sistema próprio do Clube Recreativo e Atlético Catalano, começando pela área administrativa e financeira.

## O que tem

- **Painel**: custo de pessoal mês a mês por grupo, entradas, saldo e alertas.
- **Folha e custos**: a folha de cada mês (elenco, prestadores, comissão técnica, outras despesas), entradas e pendências anotadas.
- **Conferência automática**: ao importar, cada total da planilha é recalculado linha a linha e as diferenças viram alerta.
- **Planejamento da temporada**: estudo de custo com encargos (CLT x terceirização), por competição, com simulador e premiação por jogo.
- **Relatórios**: em PDF (com o escudo) e em Excel.
- **Contas a pagar/receber, lançamentos e fluxo de caixa**: para a operação do dia a dia, com importação de qualquer planilha (extrato, contas, livro caixa).
- **Perfis**: Administrador, Financeiro (importa e lança) e Presidência (consulta).

## Rodar

```
npm install
DATABASE_URL=... npm run migrate
DATABASE_URL=... npm run create-admin -- email@clube.com "Nome"
npm run dev
```

Testes: `npm test`. Tipos: `npm run typecheck`.

## Decisões

- Next.js (App Router) + PostgreSQL, sem ORM: SQL parametrizado em `src/server`.
- A leitura das planilhas é pura (`src/lib`), roda no navegador e é testada (`tests/`).
- CPF, RG, PIX e telefones não entram nas telas de folha. A cópia integral das abas (`/planilha`) é restrita a Administrador e Financeiro.
