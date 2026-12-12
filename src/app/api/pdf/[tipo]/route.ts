import { podeLegado } from "@/server/finance/escopo-legado";
import { temporadaFinanceira } from "@/server/finance/temporadas";
import { renderToBuffer } from "@react-pdf/renderer";
import { createElement, type ReactElement } from "react";
import type { DocumentProps } from "@react-pdf/renderer";
import { registrar, usuarioAtual, veFinanceiro } from "@/server/auth";
import { dadosExecutivo, dadosMes, dadosPlanejamento, geradoEm } from "@/server/pdf/dados";
import { RelatorioExecutivo, RelatorioMes, RelatorioPlanejamento } from "@/server/pdf/relatorios";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const ym = /^\d{4}-\d{2}$/;

/** PDFs do portal: /api/pdf/executivo?de=&ate=, /api/pdf/mes?mes=, /api/pdf/planejamento. `?baixar=1` força o download. */
export async function GET(request: Request, ctx: { params: Promise<{ tipo: string }> }) {
  const u = await usuarioAtual();
  if (!u) return new Response("Entre no portal.", { status: 401 });
  if (!veFinanceiro(u)||!await podeLegado(u)) return new Response("Não encontrado.", { status: 404 });
  const { tipo } = await ctx.params;
  const sp = new URL(request.url).searchParams;
  const gerado = geradoEm();
  let doc: ReactElement<DocumentProps>;
  let nome: string;

  if (tipo === "executivo") {
    const de = sp.get("de"), ate = sp.get("ate");
    const temporada = await temporadaFinanceira({ temporada: sp.get("temporada") ?? undefined, mes: de ?? ate ?? undefined });
    const d = await dadosExecutivo(de && ym.test(de) ? de : temporada.inicio.slice(0, 7), ate && ym.test(ate) ? ate : temporada.fim.slice(0, 7));
    if (!d.serie.meses.length) return new Response("Ainda não há meses importados nesse período.", { status: 404 });
    doc = createElement(RelatorioExecutivo, { d, gerado }) as unknown as ReactElement<DocumentProps>;
    nome = `crac-executivo-${d.serie.meses[0].competencia}-a-${d.serie.meses.at(-1)!.competencia}.pdf`;
  } else if (tipo === "mes") {
    const mes = sp.get("mes") ?? "";
    const d = ym.test(mes) ? await dadosMes(mes) : null;
    if (!d) return new Response("Mês não encontrado.", { status: 404 });
    doc = createElement(RelatorioMes, { d, gerado }) as unknown as ReactElement<DocumentProps>;
    nome = `crac-folha-${mes}.pdf`;
  } else if (tipo === "planejamento") {
    const { ano } = await temporadaFinanceira({ temporada: sp.get("temporada") ?? undefined });
    const d = await dadosPlanejamento(ano);
    if (!d) return new Response("O estudo da temporada ainda não foi importado.", { status: 404 });
    doc = createElement(RelatorioPlanejamento, { d, gerado }) as unknown as ReactElement<DocumentProps>;
    nome = `crac-planejamento-${ano}.pdf`;
  } else {
    return new Response("Relatório desconhecido.", { status: 404 });
  }

  const buf = await renderToBuffer(doc);
  await registrar(u.id, "relatorio.pdf", null, { tipo, nome });
  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${sp.get("baixar") ? "attachment" : "inline"}; filename="${nome}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
