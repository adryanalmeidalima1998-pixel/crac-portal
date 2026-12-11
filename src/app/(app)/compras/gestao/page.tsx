import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead } from "@/components/ui";
import { permite } from "@/lib/permissoes";
import { STATUS_PEDIDO } from "@/lib/compras/pedidos";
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
  if (!permite(u.perfil, "cmp.pedidos", "ver_todas")) notFound();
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
      <PageHead titulo="Gestão de compras">
        {permite(u.perfil, "cad.parceiros", "ver") &&
          <Link className="btn btn-ghost" href="/financeiro/parceiros?papel=fornecedor">Cadastro de fornecedores</Link>}
        <Link className="btn btn-ghost" href="/compras/pedidos">Pedidos de compra</Link>
      </PageHead>
      <h2>Pendências</h2>
      <Tabela
        colunas={["Etapa", "Quantidade", "Valor"]}
        linhas={Object.entries(p.pendencias).map(([k, v]) => [
          etapas[k],
          v.qtd,
          moeda(v.valor),
        ])}
      />
      <h2>Entregas atrasadas</h2>
      <Tabela
        colunas={["Pedido", "Fornecedor", "Comprador", "Em atraso (dias)", "Valor"]}
        linhas={p.atrasados.map((r) => [
          <Link key={r.id} href={`/compras/pedidos/${r.id}`}>{r.numero}</Link>,
          r.fornecedor, r.comprador, r.dias, moeda(r.total),
        ])}
      />
      <h2>Pedidos recentes e aprovações</h2>
      <Tabela
        colunas={["Pedido", "Situação", "Comprador", "Aprovador", "Decisão", "Justificativa"]}
        linhas={p.recentes.map((r) => [
          <Link key={r.id} href={`/compras/pedidos/${r.id}`}>{r.numero}</Link>,
          STATUS_PEDIDO[r.status as keyof typeof STATUS_PEDIDO]?.nome ?? r.status, r.comprador, r.aprovador, r.decidido_em, r.justificativa,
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
      {!mapas.length && <p>Nenhum pedido com cotação ou justificativa.</p>}
      {mapas.map((m) => (
        <section key={m.id}>
          <h3>
            <Link href={`/compras/pedidos/${m.id}`}>{m.numero}</Link>
          </h3>
          <p>
            Comprador {m.comprador ?? "—"} · Aprovação {m.aprovador ?? "pendente"}{m.decidido_em && ` em ${m.decidido_em}`}
          </p>
          {m.cotacao_justificativa && <p>{m.cotacao_justificativa}</p>}
          {m.justificativa_direto && <p>{m.justificativa_direto}</p>}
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
              l.menor_preco ? <strong>{moeda(l.valor_total)}</strong> : moeda(l.valor_total),
              l.menor_prazo ? <strong>{l.prazo_entrega_dias}</strong> : l.prazo_entrega_dias,
              l.condicao_pagamento,
              l.escolhida ? "Sim" : "",
            ])}
          />
          {m.historico.length > 0 && <details>
            <summary>Histórico do pedido</summary>
            <Tabela
              colunas={["Data", "Responsável", "Ação", "Motivo"]}
              linhas={m.historico.map((h) => [h.quando, h.usuario, h.acao, h.motivo])}
            />
          </details>}
        </section>
      ))}
    </main>
  );
}
