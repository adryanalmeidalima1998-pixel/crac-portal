import { podeLegado } from "@/server/finance/escopo-legado";
import { GRUPOS, COMPONENTES } from "@/lib/folha/planilha";
import { veFinanceiro, usuarioAtual } from "@/server/auth";
import { excel, respostaExcel } from "@/server/excel";
import { detalheMes, resumoMeses } from "@/server/folha/consultas";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const eu = await usuarioAtual();
  if (!eu) return new Response("Entre no portal.", { status: 401 });
  if (!veFinanceiro(eu)||!await podeLegado(eu)) return new Response("Não encontrado.", { status: 404 });
  const sp = new URL(request.url).searchParams;
  const de = sp.get("de") ?? "0000-00", ate = sp.get("ate") ?? "9999-99";
  const meses = (await resumoMeses()).filter((m) => m.competencia >= de && m.competencia <= ate);
  const resumo = [
    ["Mês", ...GRUPOS, "Custo bruto", "Descontos", "Custo líquido", "Entradas", "Saldo", "Rescisões", "Total informado na planilha"],
    ...meses.map((m) => [m.competencia, ...GRUPOS.map((g) => m.porGrupo[g] ?? 0), m.bruto, m.descontos, m.bruto - m.descontos, m.entradas, m.entradas - (m.bruto - m.descontos), m.rescisoes, m.totalPlanilha]),
  ];
  const comps = Object.keys(COMPONENTES) as (keyof typeof COMPONENTES)[];
  const detalhe: (string | number | null)[][] = [["Mês", "Grupo", "Função/posição", "Nome", "Remuneração", ...comps.map((c) => COMPONENTES[c]), "Desconto", "Antecipação", "A pagar", "TRCT", "Multa FGTS", "Contrato", "Observação"]];
  for (const m of meses) {
    const d = await detalheMes(m.competencia);
    for (const i of d?.itens ?? [])
      detalhe.push([m.competencia, i.grupo, i.funcao, i.nome, i.remuneracao, ...comps.map((c) => i.componentes[c] ?? null), i.desconto, i.antecipacao, i.a_pagar, i.trct, i.multa_fgts, i.contrato, i.observacao]);
  }
  const avisos = [["Mês", "Conferência"], ...meses.flatMap((m) => m.avisos.map((a) => [m.competencia, a]))];
  const buf = await excel([{ nome: "Resumo", linhas: resumo }, { nome: "Folha detalhada", linhas: detalhe }, { nome: "Conferência", linhas: avisos }]);
  return respostaExcel(buf, "folha-crac.xlsx");
}
