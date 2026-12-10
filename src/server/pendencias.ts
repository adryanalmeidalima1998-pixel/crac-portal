import "server-only";
import { cache } from "react";
import type { Usuario } from "./auth";
import { pendenciasConfiguracao } from "./cadastros";
import { pendenciasFinanceiras } from "./finance/titulos";
import { pendenciasCompras } from "./compras/requisicoes";
import { hojeBR } from "@/lib/periodo";
import { moeda } from "@/lib/format";

export type Pendencia = { id: string; titulo: string; detalhe: string; href: string; nivel: "alerta" | "atencao" | "info"; qtd: number; modulo: string };

/** "Minhas pendências": o que pede ação do usuário, só dentro do que ele acessa. */
export const minhasPendencias = cache(async (u: Usuario): Promise<Pendencia[]> => {
  const out: Pendencia[] = [];
  const fin = await pendenciasFinanceiras(u).catch(() => null);
  if (fin) {
    const h = hojeBR().iso;
    const ate7 = new Date(Date.parse(h + "T12:00:00Z") + 7 * 86400000).toISOString().slice(0, 10);
    if (fin.pagar_venc_qtd)
      out.push({ id: "pagar-vencido", modulo: "Financeiro", nivel: "alerta", qtd: fin.pagar_venc_qtd, titulo: "Contas a pagar vencidas",
        detalhe: `${fin.pagar_venc_qtd} parcela(s), ${moeda(fin.pagar_venc)} em aberto`, href: "/financeiro/contas-a-pagar?situacao=vencido" });
    if (fin.receber_venc_qtd)
      out.push({ id: "receber-vencido", modulo: "Financeiro", nivel: "alerta", qtd: fin.receber_venc_qtd, titulo: "Contas a receber vencidas",
        detalhe: `${fin.receber_venc_qtd} parcela(s), ${moeda(fin.receber_venc)} a cobrar`, href: "/financeiro/contas-a-receber?situacao=vencido" });
    if (fin.pagar_7_qtd)
      out.push({ id: "pagar-7", modulo: "Financeiro", nivel: "atencao", qtd: fin.pagar_7_qtd, titulo: "A pagar nos próximos 7 dias",
        detalhe: `${fin.pagar_7_qtd} parcela(s), ${moeda(fin.pagar_7)}`, href: `/financeiro/contas-a-pagar?vencDe=${h}&vencAte=${ate7}` });
    if (fin.receber_7_qtd)
      out.push({ id: "receber-7", modulo: "Financeiro", nivel: "atencao", qtd: fin.receber_7_qtd, titulo: "A receber nos próximos 7 dias",
        detalhe: `${fin.receber_7_qtd} parcela(s), ${moeda(fin.receber_7)}`, href: `/financeiro/contas-a-receber?vencDe=${h}&vencAte=${ate7}` });
  }
  const cmp = await pendenciasCompras(u).catch(() => null);
  if (cmp) {
    if (cmp.aprovar)
      out.push({ id: "req-aprovar", modulo: "Compras", nivel: "alerta", qtd: cmp.aprovar, titulo: "Requisições de compra para sua decisão",
        detalhe: `${cmp.aprovar} requisição(ões), ${moeda(cmp.valorAprovar)} a comprar`, href: "/compras/requisicoes?escopo=aprovar" });
    if (cmp.devolvidas)
      out.push({ id: "req-devolvidas", modulo: "Compras", nivel: "alerta", qtd: cmp.devolvidas, titulo: "Requisições devolvidas para você ajustar",
        detalhe: `${cmp.devolvidas} requisição(ões)`, href: "/compras/requisicoes?escopo=minhas&status=devolvida" });
    if (cmp.rascunhos)
      out.push({ id: "req-rascunhos", modulo: "Compras", nivel: "atencao", qtd: cmp.rascunhos, titulo: "Rascunhos de requisição não enviados",
        detalhe: `${cmp.rascunhos} rascunho(s)`, href: "/compras/requisicoes?escopo=minhas&status=rascunho" });
    if (cmp.necessidades)
      out.push({ id: "req-necessidades", modulo: "Compras", nivel: "alerta", qtd: cmp.necessidades, titulo: "Necessidades de compra aprovadas",
        detalhe: `${cmp.necessidades} item(ns) para cotar e comprar`, href: "/compras/necessidades" });
    if (cmp.entregas)
      out.push({ id: "est-entregas", modulo: "Estoque", nivel: "alerta", qtd: cmp.entregas, titulo: "Entregas do almoxarifado a confirmar",
        detalhe: `${cmp.entregas} item(ns) reservados para requisições aprovadas`, href: "/estoque/entregas" });
  }
  if (u.perfil === "admin" || u.perfil === "presidencia") {
    for (const p of await pendenciasConfiguracao())
      out.push({ id: `cfg-${p.chave}`, modulo: "Configurações", nivel: "info", qtd: 1, titulo: p.titulo, detalhe: p.descricao,
        href: u.perfil === "admin" ? "/configuracoes" : "/" });
  }
  return out;
});

/** Número do sino: itens que pedem ação agora (vencidos e decisões de configuração). */
export async function contarPendencias(u: Usuario) {
  return (await minhasPendencias(u)).filter((p) => p.nivel !== "atencao").reduce((a, p) => a + p.qtd, 0);
}
