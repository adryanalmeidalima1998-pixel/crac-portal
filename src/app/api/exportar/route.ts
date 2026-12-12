import { podeLegado } from "@/server/finance/escopo-legado";
import { veFinanceiro, usuarioAtual } from "@/server/auth";
import { excel, respostaExcel } from "@/server/excel";
import { exportar } from "@/server/finance/lancamentos";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const eu = await usuarioAtual();
  if (!eu) return new Response("Entre no portal.", { status: 401 });
  if (!veFinanceiro(eu)||!await podeLegado(eu)) return new Response("Não encontrado.", { status: 404 });
  const sp = Object.fromEntries(new URL(request.url).searchParams);
  const linhas = await exportar(sp);
  const buf = await excel([{
    nome: "Lançamentos",
    linhas: [
      ["Tipo", "Competência", "Vencimento", "Pagamento", "Descrição", "Fornecedor/cliente", "Documento", "Categoria", "Centro de custo", "Conta", "Situação", "Valor"],
      ...linhas.map((l) => [l.tipo, l.competencia, l.vencimento, l.pagamento, l.descricao, l.contraparte, l.documento, l.categoria, l.centro, l.conta, l.atrasado ? "em atraso" : l.situacao, l.valor]),
    ],
  }]);
  return respostaExcel(buf, "lancamentos-crac.xlsx");
}
