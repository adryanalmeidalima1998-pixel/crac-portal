import {alertasProcessos} from "./governanca/alertas"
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
import { idsEntidades } from "./entidades";
import { disponibilidade } from "./saude/disponibilidade";
import { minhasEquipes } from "./futebol/elenco";
import { dadosComissao } from "./painel-comissao";
import { permite, podeArea, veTodasEntidades } from "@/lib/permissoes";
import { hojeBR } from "@/lib/periodo";
import { addDias } from "@/lib/futebol/microciclo";
import { moeda } from "@/lib/format";
import { alertasOperacao } from "./operacao-jogos";
import { podeRH } from "@/lib/rh";
import { resumoRH } from "./rh";
import { podeComunicacao } from "@/lib/comunicacao";
import { temporadaAtual } from "./configuracao";
import { resumoComunicacao } from "./comunicacao";

export type Pendencia = { id: string; titulo: string; detalhe: string; href: string; nivel: "alerta" | "atencao" | "info"; qtd: number; modulo: string };

async function alertasDisponibilidade(u: Usuario): Promise<Pendencia[]> {
  if (u.perfil === "comissao") return (await dadosComissao(u, true))?.alertas ?? [];
  if (!permite(u.perfil, "sau.saude", "disponibilidade")) return [];
  let equipe: string | undefined;
  if (u.perfil === "executivo") {
    equipe = (await minhasEquipes(u)).find((e) => e.codigo === "PRO")?.id;
    if (!equipe) return [];
  }
  const lista = await disponibilidade(u, { equipe });
  const indisponiveis = lista.filter((a) => a.situacao === "indisponivel").length;
  const restritos = lista.filter((a) => a.situacao === "restrito").length;
  const qtd = indisponiveis + restritos;
  if (!qtd) return [];
  return [{
    id: "sau-disponibilidade", modulo: "Saúde", nivel: "atencao", qtd,
    titulo: "Atletas com disponibilidade limitada",
    detalhe: [indisponiveis ? `${indisponiveis} indisponíveis` : "", restritos ? `${restritos} com restrição` : ""].filter(Boolean).join(" · "),
    href: equipe ? `/saude/disponibilidade?equipe=${equipe}` : "/saude/disponibilidade",
  }];
}

async function alertasInventario(u: Usuario): Promise<Pendencia[]> {
  const conta = permite(u.perfil, "est.estoque", "inventariar");
  const autoriza = permite(u.perfil, "est.estoque", "autorizar");
  if (!conta && !autoriza) return [];
  const [r] = await query<{ contagem: number; aprovar: number }>(
    `SELECT COUNT(*) FILTER (WHERE v.status = 'contagem')::int contagem,
            COUNT(*) FILTER (WHERE v.status = 'aguardando' AND v.enviado_por IS DISTINCT FROM $1::uuid
              AND NOT EXISTS (SELECT 1 FROM est_inventario_itens x WHERE x.inventario_id = v.id AND x.contado_por = $1))::int aprovar
     FROM est_inventarios v JOIN est_locais l ON l.id = v.local_id
     WHERE $2::boolean OR l.entidade_id = ANY($3::uuid[])`,
    [u.id, veTodasEntidades(u.perfil), await idsEntidades(u)],
  );
  const out: Pendencia[] = [];
  if (conta && r.contagem) out.push({
    id: "est-contagem", modulo: "Estoque", nivel: "atencao", qtd: r.contagem,
    titulo: "Inventários em contagem", detalhe: `${r.contagem} em andamento`, href: "/estoque/gestao",
  });
  if (autoriza && r.aprovar) out.push({
    id: "est-autorizar", modulo: "Estoque", nivel: "alerta", qtd: r.aprovar,
    titulo: "Ajustes de inventário para autorizar", detalhe: `${r.aprovar} ${r.aprovar === 1 ? "contagem" : "contagens"} com diferença`, href: "/estoque/gestao",
  });
  return out;
}

/** "Minhas pendências": o que pede ação do usuário, só dentro do que ele acessa. */
export const minhasPendencias = cache(async (u: Usuario): Promise<Pendencia[]> => {
  const out: Pendencia[] = [];
  const h = hojeBR().iso;
  const ate7 = addDias(h, 7);
  const [fin, cmp, crm, pat, nut, inventario, disp] = await Promise.all([
    pendenciasFinanceiras(u).catch(() => null),
    pendenciasCompras(u).catch(() => null),
    pendenciasCrm(u).catch(() => null),
    pendenciasPatrimonio(u).catch(() => null),
    pendenciasNutricao(u).catch(() => null),
    alertasInventario(u).catch(() => []),
    alertasDisponibilidade(u).catch(() => []),
  ]);
  if (fin) {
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
    const [itensSemPedido, ped, receber] = await Promise.all([
      permite(u.perfil, "cmp.pedidos", "incluir") ? itensParaPedido(u, null).catch(() => []) : [],
      pendenciasPedidos(u).catch(() => null),
      pedidosAReceber(u).catch(() => []),
    ]);
    const semPedido = itensSemPedido.length;
    if (semPedido)
      out.push({ id: "req-necessidades", modulo: "Compras", nivel: "alerta", qtd: semPedido, titulo: "Necessidades de compra sem pedido",
        detalhe: `${semPedido} item(ns) de requisições aprovadas para cotar e pedir`, href: "/compras/necessidades" });
    if (ped?.aprovar)
      out.push({ id: "ped-aprovar", modulo: "Compras", nivel: "alerta", qtd: ped.aprovar, titulo: "Pedidos de compra para sua decisão",
        detalhe: `${ped.aprovar} pedido(s), ${moeda(ped.valorAprovar)}`, href: "/compras/pedidos?escopo=aprovar" });
    if (ped?.enviar)
      out.push({ id: "ped-enviar", modulo: "Compras", nivel: "alerta", qtd: ped.enviar, titulo: "Pedidos aprovados a enviar ao fornecedor",
        detalhe: `${ped.enviar} pedido(s)`, href: "/compras/pedidos?escopo=todos&status=aprovado" });
    if (ped?.devolvidos)
      out.push({ id: "ped-devolvidos", modulo: "Compras", nivel: "alerta", qtd: ped.devolvidos, titulo: "Pedidos devolvidos para ajuste",
        detalhe: `${ped.devolvidos} pedido(s)`, href: "/compras/pedidos?escopo=todos&status=devolvido" });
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
  out.push(...inventario, ...disp);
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
  if (crm) {
    if (crm.retornos) out.push({ id: "crm-retornos", modulo: "Comercial", nivel: "alerta", qtd: crm.retornos, titulo: "Retornos de oportunidades vencidos ou para hoje",
      detalhe: `${crm.retornos} oportunidade(s) abertas`, href: "/comercial/funil?meus=1" });
    if (crm.tarefas) out.push({ id: "crm-tarefas", modulo: "Comercial", nivel: "alerta", qtd: crm.tarefas, titulo: "Tarefas comerciais vencidas", detalhe: `${crm.tarefas} tarefa(s)`, href: "/comercial/funil?meus=1" });
    if (crm.contrapartidas) out.push({ id: "crm-contrapartidas", modulo: "Comercial", nivel: "atencao", qtd: crm.contrapartidas, titulo: "Contrapartidas com prazo vencido",
      detalhe: `${crm.contrapartidas} contrapartida(s) não entregues`, href: "/comercial/funil?temporada=todas" });
  }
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
  if (nut) {
    if (nut.rascunhos) out.push({ id: "nut-rascunhos", modulo: "Nutrição", nivel: "atencao", qtd: nut.rascunhos,
      titulo: "Cardápios aguardando publicação", detalhe: `${nut.rascunhos} em rascunho até ${ate7.split("-").reverse().join("/")}`,
      href: `/nutricao/cardapios?status=rascunho&de=${h}&ate=${ate7}` });
    if (nut.comprar_hoje) out.push({ id: "nut-comprar", modulo: "Nutrição", nivel: "alerta", qtd: nut.comprar_hoje, titulo: "Insumos de hoje que faltam no clube",
      detalhe: `${nut.comprar_hoje} item(ns) sem saldo na cozinha nem no almoxarifado`, href: "/nutricao/cozinha" });
    if (nut.abastecer_hoje) out.push({ id: "nut-transferir", modulo: "Nutrição", nivel: "alerta", qtd: nut.abastecer_hoje, titulo: "Transferir do almoxarifado para a cozinha",
      detalhe: `${nut.abastecer_hoje} item(ns) para os cardápios de hoje`, href: "/nutricao/cozinha" });
    if (nut.preparos_hoje) out.push({ id: "nut-preparos", modulo: "Nutrição", nivel: "atencao", qtd: nut.preparos_hoje, titulo: "Refeições de hoje sem preparo confirmado",
      detalhe: `${nut.preparos_hoje} refeição(ões)`, href: "/nutricao/cozinha" });
    if (nut.dispensacoes) out.push({ id: "nut-dispensacoes", modulo: "Nutrição", nivel: "atencao", qtd: nut.dispensacoes, titulo: "Suplementos a entregar",
      detalhe: `${nut.dispensacoes} dispensação(ões) pendente(s)`, href: "/nutricao/suplementacao" });
  }
  // Consumos do DM em rascunho e prévias de importação da Fisiologia.
  if (permite(u.perfil, "sau.saude", "materiais")) {
    const n = (await query<{ n: number }>("SELECT count(*)::int n FROM dm_consumos WHERE status = 'rascunho'").catch(() => [{ n: 0 }]))[0].n;
    if (n) out.push({ id: "dm-consumos", modulo: "Saúde", nivel: "atencao", qtd: n, titulo: "Consumos do DM a confirmar", detalhe: `${n} rascunho(s): o estoque só baixa na confirmação`, href: "/dm/materiais" });
  }
  if (permite(u.perfil, "sau.saude", "importar")) {
    const n = (await query<{ n: number }>("SELECT count(*)::int n FROM fis_importacoes WHERE status = 'previa'").catch(() => [{ n: 0 }]))[0].n;
    if (n) out.push({ id: "fis-previas", modulo: "Fisiologia", nivel: "atencao", qtd: n, titulo: "Importações aguardando conferência", detalhe: `${n} prévia(s) de GPS ou bem-estar`, href: "/fisiologia" });
  }
  const avisos=await query(`SELECT DISTINCT ON(a.pedido_id) a.id,a.pedido_id,a.texto FROM cmp_avisos a JOIN cmp_pedidos p ON p.id=a.pedido_id WHERE destinatario=$1 AND p.entidade_id=ANY($2::uuid[]) AND a.criado_em>now()-interval '7 days' ORDER BY a.pedido_id,a.id DESC`,[u.id,await idsEntidades(u)])
  for(const a of avisos)out.push({id:"aviso-"+a.id,titulo:"Andamento da compra",detalhe:a.texto,href:"/compras/pedidos/"+a.pedido_id,nivel:"info",qtd:1,modulo:"Compras"})
  if (permite(u.perfil, "cfg.config", "pendencias")) {
    for (const p of await pendenciasConfiguracao())
      out.push({ id: `cfg-${p.chave}`, modulo: "Configurações", nivel: "info", qtd: 1, titulo: p.titulo, detalhe: p.descricao,
        href: "/configuracoes" });
  }
  out.push(...await alertasProcessos(u));
  out.push(...await alertasOperacao(u).catch(() => []));
  if(podeRH(u.perfil)){const r=await resumoRH(u).catch(()=>null);if(r?.docs_vencidos)out.push({id:"rh-doc-vencidos",titulo:"Documentos de RH vencidos",detalhe:"Confira os documentos dos colaboradores ativos.",href:"/rh",modulo:"RH",nivel:"alerta",qtd:r.docs_vencidos});if(r?.docs_vencendo)out.push({id:"rh-doc-vencendo",titulo:"Documentos de RH próximos do vencimento",detalhe:"Providencie renovação.",href:"/rh",modulo:"RH",nivel:"atencao",qtd:r.docs_vencendo});}
  if(podeComunicacao(u.perfil)){const r=await resumoComunicacao(u,await temporadaAtual()).catch(()=>[]);const n=r.find(x=>x.status==="revisao")?.n??0;if(n)out.push({id:"com-revisao",titulo:"Pautas aguardando revisão",detalhe:"Revise o calendário editorial.",href:"/comercial/comunicacao?status=revisao",modulo:"Comunicação",nivel:"atencao",qtd:n});}
  return out;
});

/** Número do sino: itens que pedem ação agora (vencidos e decisões de configuração). */
export async function contarPendencias(u: Usuario) {
  return (await minhasPendencias(u)).filter((p) => p.nivel !== "atencao").reduce((a, p) => a + p.qtd, 0);
}
