import { usuarioAtual } from "@/server/auth";
import { excel, respostaExcel } from "@/server/excel";
import { ESTAGIOS } from "@/lib/finance/gerencial";
import { resolverPeriodo, hojeBR } from "@/lib/periodo";
import { uuidOuNull } from "@/components/ui";
import { fluxoCaixa, nomesCadastro, orcamentoComparado, podeGerencial } from "@/server/finance/gerencial";

export const dynamic = "force-dynamic";

/** Relatório gerencial em Excel por período, entidade e centro de custo: orçamento, origens dos valores e fluxo de caixa. */
export async function GET(request: Request) {
  const eu = await usuarioAtual();
  if (!eu) return new Response("Entre no portal.", { status: 401 });
  if (!podeGerencial(eu, "ver")) return new Response("Não encontrado.", { status: 404 });
  const sp = Object.fromEntries(new URL(request.url).searchParams);
  const p = resolverPeriodo(sp);
  const f = { de: p.de, ate: p.ate, centro: uuidOuNull(sp.centro), entidade: uuidOuNull(sp.entidade) };
  const [cmp, fx, nomes] = await Promise.all([orcamentoComparado(eu, f, true), fluxoCaixa(eu, f, hojeBR().iso), nomesCadastro()]);
  const comp = (d: string) => d.slice(0, 7);
  const buf = await excel([
    {
      nome: "Orçamento",
      linhas: [
        ["Competência", "Centro de custo", "Natureza", "Orçado", "Pedidos a faturar", "Notas sem título", "Títulos em aberto", "Previstos da planilha", "Comprometido", "Realizado", "Saldo"],
        ...cmp.linhas.map((l) => [comp(l.competencia), l.centro, l.natureza, l.orcado, l.pedido, l.sem_titulo, l.titulo_aberto, l.previsto, l.comprometido, l.realizado, l.saldo]),
      ],
    },
    {
      nome: "Origens",
      linhas: [
        ["Tipo", "Estágio", "Origem", "Descrição", "Entidade", "Centro de custo", "Natureza", "Competência", "Vencimento ou pagamento", "Valor"],
        ...cmp.movimentos.map((m) => [m.tipo, ESTAGIOS[m.estagio], m.origem_numero, m.descricao, nomes.entidades.get(m.entidade_id ?? "") ?? "", nomes.centros.get(m.centro_custo_id ?? "") ?? "",
          nomes.naturezas.get(m.natureza_id ?? "") ?? "", comp(m.competencia), m.data_fluxo ?? "", m.valor]),
      ],
    },
    {
      nome: "Fluxo de caixa",
      linhas: [
        ["Mês", "Entradas realizadas", "Entradas previstas", "Saídas realizadas", "Saídas previstas", "Vencido a receber", "Vencido a pagar", "Saldo realizado", "Saldo projetado"],
        ...fx.meses.map((m) => [m.mes, m.entradas_real, m.entradas_prev, m.saidas_real, m.saidas_prev, m.vencido_receber, m.vencido_pagar, m.saldo_real, m.saldo_projetado]),
      ],
    },
  ]);
  return respostaExcel(buf, `financeiro-gerencial-${f.de}-${f.ate}.xlsx`);
}
