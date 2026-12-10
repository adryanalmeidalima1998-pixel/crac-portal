import Link from "next/link";
import { exigirArea } from "@/server/auth";
import { painelCompras, mapasDeCotacao } from "@/server/compras/gestao";
import { Tabela } from "@/components/rotina-campos";
const moeda = (n: number) =>
  n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ mes?: string }>;
}) {
  const u = await exigirArea("compras");
  const [p, mapas] = await Promise.all([
    painelCompras(u, (await searchParams).mes),
    mapasDeCotacao(u),
  ]);
  const etapas: Record<string, string> = {
    req_aprovar: "Requisições para aprovar",
    req_sem_pedido: "Requisições sem pedido",
    ped_rascunho: "Pedidos em elaboração",
    ped_aprovar: "Pedidos para aprovar",
    ped_enviar: "Pedidos para enviar",
    ped_receber: "Pedidos para receber",
  };
  return (
    <main>
      <h1>Gestão de compras</h1>
      <Link href="/financeiro/parceiros?papel=fornecedor">
        Cadastro de fornecedores
      </Link>
      <h2>Pendências</h2>
      <Tabela
        colunas={["Etapa", "Quantidade", "Valor"]}
        linhas={Object.entries(p.pendencias).map(([k, v]) => [
          etapas[k],
          v.qtd,
          moeda(v.valor),
        ])}
      />
      <h2>Compras aprovadas por área</h2>
      <form>
        <input aria-label="Mês" type="month" name="mes" defaultValue={p.mes} />
        <button className="btn">Consultar</button>
      </form>
      <Tabela
        colunas={["Centro de custo", "Pedidos", "Valor"]}
        linhas={p.gasto.map((g) => [g.area, g.pedidos, moeda(g.valor)])}
      />
      <h2>Mapa de cotações</h2>
      {mapas.map((m) => (
        <section key={m.id}>
          <h3>
            <Link href={`/compras/pedidos/${m.id}`}>{m.numero}</Link>
          </h3>
          <p>
            Comprador {m.comprador} · Aprovação {m.aprovador ?? "pendente"} ·{" "}
            {m.cotacao_justificativa ?? m.justificativa_direto}
          </p>
          <Tabela
            colunas={[
              "Fornecedor",
              "Preço",
              "Prazo em dias",
              "Pagamento",
              "Escolhida",
            ]}
            linhas={m.mapa.linhas.map((l) => [
              l.fornecedor,
              moeda(l.valor_total),
              l.prazo_entrega_dias,
              l.condicao_pagamento,
              l.escolhida ? "Sim" : "",
            ])}
          />
        </section>
      ))}
    </main>
  );
}
