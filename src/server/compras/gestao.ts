import "server-only";
import { query } from "../db";
import type { Usuario } from "../auth";
import { ErroCompras } from "./requisicoes";
import { permite } from "@/lib/permissoes";
import { hojeBR } from "@/lib/periodo";
import { mapaCotacoes, type Cotacao } from "@/lib/compras/gestao";

const exigirVer = (u: Usuario) => {
  if (!permite(u.perfil, "cmp.pedidos", "ver_todas")) throw new ErroCompras("Seu perfil não acessa a gestão de compras.");
};

/** Pendências do processo de compra, da requisição ao título, com o responsável de cada etapa. */
export async function painelCompras(u: Usuario, mes?: string | null) {
  exigirVer(u);
  const hoje = hojeBR().iso;
  const ref = mes && /^\d{4}-\d{2}$/.test(mes) ? `${mes}-01` : `${hoje.slice(0, 7)}-01`;
  const [pend, gasto, atrasados, notas, recentes] = await Promise.all([
    query<{ etapa: string; qtd: number; valor: number }>(
      `SELECT 'req_aprovar' etapa, COUNT(*)::int qtd, COALESCE(SUM(valor_compra_estimado), 0)::float valor FROM cmp_requisicoes WHERE status = 'aguardando_aprovacao'
       UNION ALL SELECT 'req_sem_pedido', COUNT(*)::int, COALESCE(SUM(r.valor_compra_estimado), 0)::float FROM cmp_requisicoes r
         WHERE r.status = 'aprovada' AND EXISTS (SELECT 1 FROM cmp_requisicao_itens ri WHERE ri.requisicao_id = r.id AND ri.qtd_compra > 0
           AND NOT EXISTS (SELECT 1 FROM cmp_pedido_itens pi JOIN cmp_pedidos p ON p.id = pi.pedido_id WHERE pi.requisicao_item_id = ri.id AND p.status NOT IN ('cancelado', 'recusado')))
       UNION ALL SELECT 'ped_rascunho', COUNT(*)::int, COALESCE(SUM(total), 0)::float FROM cmp_pedidos WHERE status IN ('rascunho', 'devolvido')
       UNION ALL SELECT 'ped_aprovar', COUNT(*)::int, COALESCE(SUM(total), 0)::float FROM cmp_pedidos WHERE status = 'aguardando_aprovacao'
       UNION ALL SELECT 'ped_enviar', COUNT(*)::int, COALESCE(SUM(total), 0)::float FROM cmp_pedidos WHERE status = 'aprovado'
       UNION ALL SELECT 'ped_receber', COUNT(*)::int, COALESCE(SUM(total), 0)::float FROM cmp_pedidos WHERE status = 'enviado' AND status_recebimento <> 'recebido'`),
    // Gasto do mês por área: pedidos aprovados ou enviados no mês, repartidos pelo rateio dos itens.
    query<{ centro_custo_id: string; area: string; pedidos: number; valor: number }>(
      `SELECT cc.id centro_custo_id, COALESCE(cc.codigo || ' · ', '') || cc.nome area, COUNT(DISTINCT p.id)::int pedidos, SUM(r.valor)::float valor
       FROM cmp_pedidos p JOIN cmp_pedido_itens i ON i.pedido_id = p.id JOIN cmp_pedido_rateios r ON r.pedido_item_id = i.id JOIN centros_custo cc ON cc.id = r.centro_custo_id
       WHERE p.status IN ('aprovado', 'enviado') AND p.data_pedido >= $1::date AND p.data_pedido < ($1::date + interval '1 month')
       GROUP BY cc.id ORDER BY 4 DESC`, [ref]),
    query<{ id: string; numero: string; fornecedor: string; prazo_entrega: string; dias: number; total: number; status_recebimento: string; comprador: string | null }>(
      `SELECT p.id, p.numero, COALESCE(pa.nome_fantasia, pa.nome) fornecedor, p.prazo_entrega::text prazo_entrega, ($1::date - p.prazo_entrega)::int dias, p.total::float total,
              p.status_recebimento, uc.nome comprador
       FROM cmp_pedidos p JOIN parceiros pa ON pa.id = p.fornecedor_id LEFT JOIN usuarios uc ON uc.id = p.criado_por
       WHERE p.status = 'enviado' AND p.status_recebimento <> 'recebido' AND p.prazo_entrega < $1::date ORDER BY p.prazo_entrega`, [hoje]),
    query<{ qtd: number; valor: number }>(
      `SELECT COUNT(*)::int qtd, COALESCE(SUM(valor_total), 0)::float valor FROM fin_documentos_fiscais WHERE titulo_id IS NULL AND titulo_situacao = 'pendente'`),
    query<{ id: string; numero: string; status: string; fornecedor: string; total: number; comprador: string | null; aprovador: string | null; decidido_em: string | null; justificativa: string | null }>(
      `SELECT p.id, p.numero, p.status, COALESCE(pa.nome_fantasia, pa.nome) fornecedor, p.total::float total, uc.nome comprador, ua.nome aprovador,
              to_char(p.decidido_em AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI') decidido_em, COALESCE(p.cotacao_justificativa, p.justificativa_direto) justificativa
       FROM cmp_pedidos p JOIN parceiros pa ON pa.id = p.fornecedor_id LEFT JOIN usuarios uc ON uc.id = p.criado_por LEFT JOIN usuarios ua ON ua.id = p.aprovador_id
       WHERE p.status NOT IN ('rascunho') ORDER BY p.atualizado_em DESC LIMIT 12`),
  ]);
  return { mes: ref.slice(0, 7), pendencias: Object.fromEntries(pend.map((p) => [p.etapa, { qtd: p.qtd, valor: p.valor }])), gasto, atrasados, notas: notas[0], recentes };
}

/** Fornecedores = parceiros com o papel fornecedor, com o histórico de compras, cotações e pontualidade. */
export async function fornecedores(u: Usuario, q?: string | null) {
  exigirVer(u);
  const termo = q?.trim() ? `%${q.trim().replace(/[%_\\]/g, (c) => "\\" + c)}%` : null;
  return query<{ id: string; nome: string; documento: string | null; cidade: string | null; uf: string | null; ativo: boolean; pedidos: number; comprado: number;
    ultimo_pedido: string | null; cotacoes: number; vencidas: number; entregas: number; no_prazo: number }>(
    `SELECT pa.id, COALESCE(pa.nome_fantasia, pa.nome) nome, pa.documento, pa.cidade, pa.uf, pa.ativo,
            (SELECT COUNT(*) FROM cmp_pedidos p WHERE p.fornecedor_id = pa.id AND p.status IN ('aprovado', 'enviado'))::int pedidos,
            COALESCE((SELECT SUM(p.total) FROM cmp_pedidos p WHERE p.fornecedor_id = pa.id AND p.status IN ('aprovado', 'enviado')), 0)::float comprado,
            (SELECT MAX(p.data_pedido)::text FROM cmp_pedidos p WHERE p.fornecedor_id = pa.id AND p.status IN ('aprovado', 'enviado')) ultimo_pedido,
            (SELECT COUNT(*) FROM cmp_cotacoes c WHERE c.fornecedor_id = pa.id)::int cotacoes,
            (SELECT COUNT(*) FROM cmp_cotacoes c WHERE c.fornecedor_id = pa.id AND c.escolhida)::int vencidas,
            (SELECT COUNT(*) FROM cmp_recebimentos r JOIN cmp_pedidos p ON p.id = r.pedido_id WHERE p.fornecedor_id = pa.id AND r.status = 'confirmado' AND p.prazo_entrega IS NOT NULL)::int entregas,
            (SELECT COUNT(*) FROM cmp_recebimentos r JOIN cmp_pedidos p ON p.id = r.pedido_id WHERE p.fornecedor_id = pa.id AND r.status = 'confirmado' AND r.data_recebimento <= p.prazo_entrega)::int no_prazo
     FROM parceiros pa WHERE 'fornecedor' = ANY(pa.papeis) AND ($1::text IS NULL OR pa.nome ILIKE $1 OR pa.nome_fantasia ILIKE $1 OR pa.documento ILIKE $1)
     ORDER BY 7 DESC, 2 LIMIT 500`, [termo]);
}

/**
 * Mapa comparativo das cotações de cada pedido: preço, prazo e condição lado a lado, com a escolhida, a justificativa
 * (quando não é a de menor preço ou quando faltou cotação), quem comprou, quem aprovou e o histórico de decisões.
 */
export async function mapasDeCotacao(u: Usuario, f: { pedido?: string | null; limite?: number } = {}) {
  exigirVer(u);
  const ped = f.pedido && /^[0-9a-f-]{36}$/i.test(f.pedido) ? f.pedido : null;
  const pedidos = await query<{ id: string; numero: string; status: string; data_pedido: string | null; total: number; fornecedor_id: string; fornecedor: string;
    cotacao_justificativa: string | null; justificativa_direto: string | null; comprador: string | null; aprovador: string | null; decidido_em: string | null;
    cotacoes: Cotacao[]; historico: { acao: string; para_status: string | null; motivo: string | null; usuario: string | null; quando: string }[]; minimas: number }>(
    `SELECT p.id, p.numero, p.status, p.data_pedido::text data_pedido, p.total::float total, p.fornecedor_id, COALESCE(pf.nome_fantasia, pf.nome) fornecedor,
            p.cotacao_justificativa, p.justificativa_direto, uc.nome comprador, ua.nome aprovador,
            to_char(p.decidido_em AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI') decidido_em,
            COALESCE((SELECT json_agg(json_build_object('fornecedor_id', c.fornecedor_id, 'fornecedor', COALESCE(pc.nome_fantasia, pc.nome), 'valor_total', c.valor_total::float,
                      'prazo_entrega_dias', c.prazo_entrega_dias, 'condicao_pagamento', c.condicao_pagamento, 'validade', c.validade, 'observacao', c.observacao, 'escolhida', c.escolhida)
                      ORDER BY c.valor_total) FROM cmp_cotacoes c JOIN parceiros pc ON pc.id = c.fornecedor_id WHERE c.pedido_id = p.id), '[]') cotacoes,
            COALESCE((SELECT json_agg(json_build_object('acao', h.acao, 'para_status', h.para_status, 'motivo', h.motivo, 'usuario', uh.nome,
                      'quando', to_char(h.criado_em AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI')) ORDER BY h.id)
                      FROM cmp_pedido_historico h LEFT JOIN usuarios uh ON uh.id = h.usuario_id WHERE h.pedido_id = p.id), '[]') historico,
            (SELECT CASE WHEN p.total >= cotacao_a_partir_de THEN cotacoes_minimas ELSE 0 END FROM cmp_parametros WHERE id)::int minimas
     FROM cmp_pedidos p JOIN parceiros pf ON pf.id = p.fornecedor_id LEFT JOIN usuarios uc ON uc.id = p.criado_por LEFT JOIN usuarios ua ON ua.id = p.aprovador_id
     WHERE ($1::uuid IS NULL OR p.id = $1) AND p.status <> 'cancelado'
       AND ($1::uuid IS NOT NULL OR EXISTS (SELECT 1 FROM cmp_cotacoes c WHERE c.pedido_id = p.id) OR p.cotacao_justificativa IS NOT NULL)
     ORDER BY p.criado_em DESC LIMIT $2`, [ped, f.limite ?? 50]);
  return pedidos.map((p) => ({ ...p, mapa: mapaCotacoes(p.cotacoes, p.minimas) }));
}
