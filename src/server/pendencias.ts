import "server-only";
import { cache } from "react";
import { query } from "./db";
import type { Usuario } from "./auth";
import { pendenciasConfiguracao } from "./cadastros";
import { pendenciasFinanceiras } from "./finance/titulos";
import { pendenciasCompras } from "./compras/requisicoes";
import { itensParaPedido, pendenciasPedidos } from "./compras/pedidos";
import { pedidosAReceber } from "./compras/recebimentos";
import { pendenciasContratos } from "./juridico/contratos";
import { pendenciasCrm } from "./comercial/crm";
import { pendenciasPatrimonio } from "./patrimonio/imoveis";
import { pendenciasNutricao } from "./nutricao/cardapios";
import { podeArea } from "@/lib/permissoes";
import { permite } from "@/lib/permissoes";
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
    // Fila de Compras: saldo autorizado ainda sem pedido (o que já está em pedido sai daqui).
    const semPedido = permite(u.perfil, "cmp.pedidos", "incluir") ? (await itensParaPedido(u, null)).length : 0;
    if (semPedido)
      out.push({ id: "req-necessidades", modulo: "Compras", nivel: "alerta", qtd: semPedido, titulo: "Necessidades de compra sem pedido",
        detalhe: `${semPedido} item(ns) de requisições aprovadas para cotar e pedir`, href: "/compras/necessidades" });
    const ped = await pendenciasPedidos(u).catch(() => null);
    if (ped?.aprovar)
      out.push({ id: "ped-aprovar", modulo: "Compras", nivel: "alerta", qtd: ped.aprovar, titulo: "Pedidos de compra para sua decisão",
        detalhe: `${ped.aprovar} pedido(s), ${moeda(ped.valorAprovar)}`, href: "/compras/pedidos?escopo=aprovar" });
    if (ped?.enviar)
      out.push({ id: "ped-enviar", modulo: "Compras", nivel: "alerta", qtd: ped.enviar, titulo: "Pedidos aprovados a enviar ao fornecedor",
        detalhe: `${ped.enviar} pedido(s)`, href: "/compras/pedidos?escopo=todos&status=aprovado" });
    if (ped?.devolvidos)
      out.push({ id: "ped-devolvidos", modulo: "Compras", nivel: "alerta", qtd: ped.devolvidos, titulo: "Pedidos devolvidos para ajuste",
        detalhe: `${ped.devolvidos} pedido(s)`, href: "/compras/pedidos?escopo=todos&status=devolvido" });
    const receber = await pedidosAReceber(u).catch(() => []);
    const mat = receber.filter((p) => p.natureza === "material").length;
    const srv = receber.filter((p) => p.natureza === "servico").length;
    if (mat)
      out.push({ id: "ped-receber", modulo: "Estoque", nivel: "atencao", qtd: mat, titulo: "Pedidos de compra aguardando entrega",
        detalhe: `${mat} pedido(s) aprovados para receber`, href: "/estoque/entrada" });
    if (srv)
      out.push({ id: "ped-aceite", modulo: "Compras", nivel: "atencao", qtd: srv, titulo: "Serviços aguardando aceite",
        detalhe: `${srv} pedido(s) de serviço`, href: "/compras/pedidos?escopo=todos&status=enviado" });
    if (cmp.entregas)
      out.push({ id: "est-entregas", modulo: "Estoque", nivel: "alerta", qtd: cmp.entregas, titulo: "Entregas do almoxarifado a confirmar",
        detalhe: `${cmp.entregas} item(ns) reservados para requisições aprovadas`, href: "/estoque/entregas" });
  }
  // Etapa 17: estoque abaixo do mínimo (disponível somado nos locais), para o almoxarifado e para Compras.
  if (permite(u.perfil, "est.estoque", "ver") || permite(u.perfil, "cmp.pedidos", "incluir")) {
    const n = (await query<{ n: number }>(
      `SELECT COUNT(*)::int n FROM est_itens i WHERE i.ativo AND i.estoque_minimo > 0 AND
         COALESCE((SELECT SUM(CASE WHEN m.tipo IN ('entrada','ajuste_entrada') THEN m.quantidade ELSE -m.quantidade END) FROM est_movimentos m WHERE m.item_id = i.id), 0)
         - COALESCE((SELECT SUM(r.quantidade) FROM est_reservas r WHERE r.item_id = i.id AND r.status = 'ativa'), 0) < i.estoque_minimo`).catch(() => [{ n: 0 }]))[0].n;
    if (n) out.push({ id: "est-minimo", modulo: "Estoque", nivel: "alerta", qtd: n, titulo: "Itens abaixo do estoque mínimo",
      detalhe: `${n} item(ns) com disponível menor que o mínimo: avaliar reposição`, href: permite(u.perfil, "est.estoque", "ver") ? "/estoque/itens?abaixo=1" : "/compras/necessidades" });
  }
  if (podeArea(u.perfil, "juridico")) {
    const j = await pendenciasContratos(u).catch(() => null);
    const add = (id: string, qtd: number, titulo: string, href: string, nivel: "alerta" | "atencao" = "alerta") => {
      if (qtd) out.push({ id, modulo: "Jurídico", nivel, qtd, titulo, detalhe: `${qtd} contrato(s)`, href });
    };
    if (j) {
      add("jur-revisar", j.revisar, "Minutas aguardando revisão jurídica", "/juridico/minutas?status=em_revisao");
      add("jur-aprovar", j.aprovar, "Contratos revisados aguardando sua aprovação", "/juridico/minutas?status=revisado");
      add("jur-assinar", j.assinar, "Contratos aprovados aguardando assinatura", "/juridico/minutas?status=aprovado");
      add("jur-ativar", j.ativar, "Contratos assinados ainda não ativados no financeiro", "/juridico/contratos?status=assinado");
      add("jur-vencendo", j.vencendo, "Contratos vencendo em 60 dias", "/juridico/contratos?vencendo=1", "atencao");
    }
  }
  const crm = await pendenciasCrm(u).catch(() => null);
  if (crm) {
    if (crm.retornos) out.push({ id: "crm-retornos", modulo: "Comercial", nivel: "alerta", qtd: crm.retornos, titulo: "Retornos de oportunidades vencidos ou para hoje",
      detalhe: `${crm.retornos} oportunidade(s) abertas`, href: "/comercial/funil?meus=1" });
    if (crm.tarefas) out.push({ id: "crm-tarefas", modulo: "Comercial", nivel: "alerta", qtd: crm.tarefas, titulo: "Tarefas comerciais vencidas", detalhe: `${crm.tarefas} tarefa(s)`, href: "/comercial/funil?meus=1" });
    if (crm.contrapartidas) out.push({ id: "crm-contrapartidas", modulo: "Comercial", nivel: "atencao", qtd: crm.contrapartidas, titulo: "Contrapartidas com prazo vencido",
      detalhe: `${crm.contrapartidas} contrapartida(s) não entregues`, href: "/comercial/funil?temporada=todas" });
  }
  const pat = await pendenciasPatrimonio(u).catch(() => null);
  if (pat) {
    if (pat.minhas_atrasadas) out.push({ id: "pat-om-minhas", modulo: "Patrimônio", nivel: "alerta", qtd: pat.minhas_atrasadas, titulo: "Suas ordens de manutenção com prazo vencido",
      detalhe: `${pat.minhas_atrasadas} ordem(ns)`, href: "/patrimonio/manutencoes?minhas=1&atrasadas=1" });
    if (pat.atrasadas) out.push({ id: "pat-om-atrasadas", modulo: "Patrimônio", nivel: "atencao", qtd: pat.atrasadas, titulo: "Ordens de manutenção atrasadas",
      detalhe: `${pat.atrasadas} ordem(ns) com prazo vencido`, href: "/patrimonio/manutencoes?atrasadas=1" });
    if (pat.docs_vencidos) out.push({ id: "pat-docs-vencidos", modulo: "Patrimônio", nivel: "alerta", qtd: pat.docs_vencidos, titulo: "Documentos de imóveis vencidos",
      detalhe: `${pat.docs_vencidos} documento(s)`, href: "/patrimonio/documentos?situacao=vencido" });
    if (pat.docs_vencendo) out.push({ id: "pat-docs-vencendo", modulo: "Patrimônio", nivel: "atencao", qtd: pat.docs_vencendo, titulo: "Documentos de imóveis perto do vencimento",
      detalhe: `${pat.docs_vencendo} documento(s)`, href: "/patrimonio/documentos?situacao=vence_em_breve" });
    if (pat.locacoes_vencendo) out.push({ id: "pat-locacoes", modulo: "Patrimônio", nivel: "atencao", qtd: pat.locacoes_vencendo, titulo: "Locações perto do fim da vigência",
      detalhe: `${pat.locacoes_vencendo} locação(ões)`, href: "/patrimonio/locacoes" });
  }
  const nut = await pendenciasNutricao(u).catch(() => null);
  if (nut) {
    if (nut.comprar_hoje) out.push({ id: "nut-comprar", modulo: "Nutrição", nivel: "alerta", qtd: nut.comprar_hoje, titulo: "Insumos de hoje que faltam no clube",
      detalhe: `${nut.comprar_hoje} item(ns) sem saldo na cozinha nem no almoxarifado`, href: "/nutricao/cozinha" });
    if (nut.abastecer_hoje) out.push({ id: "nut-transferir", modulo: "Nutrição", nivel: "alerta", qtd: nut.abastecer_hoje, titulo: "Transferir do almoxarifado para a cozinha",
      detalhe: `${nut.abastecer_hoje} item(ns) para os cardápios de hoje`, href: "/nutricao/cozinha" });
    if (nut.preparos_hoje) out.push({ id: "nut-preparos", modulo: "Nutrição", nivel: "atencao", qtd: nut.preparos_hoje, titulo: "Refeições de hoje sem preparo confirmado",
      detalhe: `${nut.preparos_hoje} refeição(ões)`, href: "/nutricao/cozinha" });
    if (nut.dispensacoes) out.push({ id: "nut-dispensacoes", modulo: "Nutrição", nivel: "atencao", qtd: nut.dispensacoes, titulo: "Suplementos a entregar",
      detalhe: `${nut.dispensacoes} dispensação(ões) pendente(s)`, href: "/nutricao/suplementacao" });
  }
  // Etapa 10: consumos do DM em rascunho, prévias de importação da Fisiologia e atletas indisponíveis.
  if (permite(u.perfil, "sau.saude", "materiais")) {
    const n = (await query<{ n: number }>("SELECT count(*)::int n FROM dm_consumos WHERE status = 'rascunho'").catch(() => [{ n: 0 }]))[0].n;
    if (n) out.push({ id: "dm-consumos", modulo: "Saúde", nivel: "atencao", qtd: n, titulo: "Consumos do DM a confirmar", detalhe: `${n} rascunho(s): o estoque só baixa na confirmação`, href: "/dm/materiais" });
  }
  if (permite(u.perfil, "sau.saude", "importar")) {
    const n = (await query<{ n: number }>("SELECT count(*)::int n FROM fis_importacoes WHERE status = 'previa'").catch(() => [{ n: 0 }]))[0].n;
    if (n) out.push({ id: "fis-previas", modulo: "Fisiologia", nivel: "atencao", qtd: n, titulo: "Importações aguardando conferência", detalhe: `${n} prévia(s) de GPS ou bem-estar`, href: "/fisiologia" });
  }
  if (u.perfil === "admin" || u.perfil === "presidencia") {
    for (const p of await pendenciasConfiguracao())
      out.push({ id: `cfg-${p.chave}`, modulo: "Configurações", nivel: "info", qtd: 1, titulo: p.titulo, detalhe: p.descricao,
        href: "/configuracoes" });
  }
  return out;
});

/** Número do sino: itens que pedem ação agora (vencidos e decisões de configuração). */
export async function contarPendencias(u: Usuario) {
  return (await minhasPendencias(u)).filter((p) => p.nivel !== "atencao").reduce((a, p) => a + p.qtd, 0);
}
