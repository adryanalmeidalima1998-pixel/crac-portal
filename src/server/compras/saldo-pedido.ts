import type { PoolClient } from "pg";
import type { Usuario } from "../auth";
import { concluirSeAtendida } from "../estoque";
import { ATIVOS, COMPROMETIDOS, statusCompraItem } from "@/lib/compras/pedidos";
export async function recalcularOrigem(
  c: PoolClient,
  u: Usuario,
  reqItens: string[],
) {
  if (!reqItens.length) return;
  const r = await c.query<{
    id: string;
    requisicao_id: string;
    qtd_compra: number;
    ativos: number;
    comprometido: number;
  }>(
    `SELECT ri.id, ri.requisicao_id, ri.qtd_compra::float qtd_compra,
            COALESCE(SUM(pi.quantidade) FILTER (WHERE p.status = ANY($2::text[])), 0)::float ativos,
            COALESCE(SUM(pi.quantidade) FILTER (WHERE p.status = ANY($3::text[])), 0)::float comprometido
     FROM cmp_requisicao_itens ri LEFT JOIN cmp_pedido_itens pi ON pi.requisicao_item_id = ri.id LEFT JOIN cmp_pedidos p ON p.id = pi.pedido_id
     WHERE ri.id = ANY($1::uuid[]) GROUP BY ri.id`,
    [reqItens, ATIVOS, COMPROMETIDOS],
  );
  for (const x of r.rows)
    await c.query(
      "UPDATE cmp_requisicao_itens SET status_compra = $2 WHERE id = $1",
      [x.id, statusCompraItem(x.qtd_compra, x.ativos, x.comprometido)],
    );
  for (const req of new Set(r.rows.map((x) => x.requisicao_id))) {
    const s = await c.query<{ status: string; pend: boolean }>(
      `SELECT status, EXISTS (SELECT 1 FROM cmp_requisicao_itens WHERE requisicao_id = $1 AND qtd_compra > 0 AND status_compra IN ('pendente','em_cotacao')) pend
       FROM cmp_requisicoes WHERE id = $1`,
      [req],
    );
    if (s.rows[0]?.status === "concluida" && s.rows[0].pend) {
      await c.query(
        "UPDATE cmp_requisicoes SET status = 'aprovada', atualizado_em = now() WHERE id = $1",
        [req],
      );
      await c.query(
        "INSERT INTO cmp_requisicao_historico (requisicao_id, acao, de_status, para_status, motivo, usuario_id) VALUES ($1,'reabrir','concluida','aprovada',$2,$3)",
        [
          req,
          "Pedido cancelado ou reaberto. O item voltou para a fila de compras.",
          u.id,
        ],
      );
    } else await concluirSeAtendida(c, u, req);
  }
}

// ---------------------------------------------------------------- gravação
