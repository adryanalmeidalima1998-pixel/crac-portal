import "server-only";
import type { PoolClient } from "pg";
import {
  aceito,
  itens,
  resultados,
  estados,
  type Item,
  type Etapa,
} from "@/lib/fornecedores";
import { hojeBR } from "@/lib/periodo";
export class ErroFornecedor extends Error {}
export const hoje = () => hojeBR().iso;
export async function validar(
  c: PoolClient,
  ent: string,
  parceiro: string,
  contrato: string,
  fontes: string[],
  etapa: Etapa,
  data = hoje(),
) {
  // Nenhuma proibição presumida. A união das regras aplicáveis impede que uma regra genérica apague outra específica.
  const regras = (
    await c.query(
      `SELECT id,requisitos FROM forn_regras WHERE entidade_id=$1 AND etapa=$2
 AND contrato IN ('todos',$3) AND (fonte_id IS NULL OR fonte_id=ANY($4::uuid[]))
 AND ($5::date BETWEEN inicio AND fim OR $6::date BETWEEN inicio AND fim) ORDER BY id`,
      [ent, etapa, contrato, fontes, data, hoje()],
    )
  ).rows;
  if (!regras.length) return;
  const exigidos = new Set<Item>(regras.flatMap((x) => x.requisitos));
  const p = (
    await c.query(
      `SELECT f.*,f.validade::text ate FROM forn_protocolos f JOIN parceiros a ON a.id=f.parceiro_id AND a.documento=f.documento
 WHERE f.entidade_id=$1 AND a.id=$2 AND a.ativo ORDER BY f.atualizado_em DESC,f.id LIMIT 1 FOR SHARE OF f,a`,
      [ent, parceiro],
    )
  ).rows[0];
  const msg = (s: string) =>
    new ErroFornecedor(
      "Fornecedor · " +
        s +
        ". Regularize em Compras → Habilitação antes de prosseguir.",
    );
  if (!p || !p.contato_em)
    throw msg("confirme o contato e vincule o protocolo ao documento exato");
  const limite = data > hoje() ? data : hoje();
  if (p.estado !== "habilitado" || !p.ate || p.ate < limite)
    throw msg(
      p.estado === "habilitado"
        ? "habilitação vencida"
        : estados[p.estado as keyof typeof estados],
    );
  const registros = (
    await c.query(
      "SELECT DISTINCT ON(item) item,resultado,validade::text ate,arquivo_id FROM forn_conferencias WHERE protocolo_id=$1 ORDER BY item,id DESC",
      [p.id],
    )
  ).rows;
  for (const k of exigidos) {
    if (k === "habilitacao") continue;
    if (k === "banco") {
      if (!p.banco_em) throw msg("revalide a titularidade bancária");
      continue;
    }
    if (k === "sancoes") {
      for (const regra of regras.filter((r) => r.requisitos.includes(k))) {
        const x = (
          await c.query(
            "SELECT resultado,validade::text ate,arquivo_id FROM forn_conferencias WHERE protocolo_id=$1 AND item='sancoes' AND (regra_id=$2 OR regra_id IS NULL) ORDER BY id DESC LIMIT 1",
            [p.id, regra.id],
          )
        ).rows[0];
        if (
          !x ||
          !aceito(k, x.resultado) ||
          !x.arquivo_id ||
          !x.ate ||
          x.ate < limite
        )
          throw msg(
            "Sanções · revisão documental necessária na regra " + regra.id,
          );
      }
      continue;
    }
    const x = registros.find((r) => r.item === k);
    if (!x || !aceito(k, x.resultado) || !x.arquivo_id)
      throw msg(
        itens[k] +
          " · " +
          (x
            ? resultados[x.resultado as keyof typeof resultados]
            : "anexe evidência e registre revisão"),
      );
    if (!x.ate || x.ate < limite) throw msg(itens[k] + " · renove a validade");
  }
}
export async function verificarCompra(
  c: PoolClient,
  id: string,
  autorizar = false,
) {
  const p = (
    await c.query(
      `SELECT p.entidade_id,p.fornecedor_id,p.natureza,ARRAY(SELECT DISTINCT fonte_id FROM fin_fonte_rateios WHERE pedido_id=p.id) fontes FROM cmp_pedidos p WHERE p.id=$1`,
      [id],
    )
  ).rows[0];
  const lista = (
    await c.query("SELECT fornecedor_id FROM cmp_cotacoes WHERE pedido_id=$1", [
      id,
    ])
  ).rows;
  for (const x of lista)
    await validar(
      c,
      p.entidade_id,
      x.fornecedor_id,
      p.natureza,
      p.fontes,
      "cotacao",
    );
  await validar(
    c,
    p.entidade_id,
    p.fornecedor_id,
    p.natureza,
    p.fontes,
    "escolha",
  );
  if (autorizar)
    await validar(
      c,
      p.entidade_id,
      p.fornecedor_id,
      p.natureza,
      p.fontes,
      "autorizacao",
    );
}
export async function verificarPagamento(
  c: PoolClient,
  id: string,
  dia: string,
  fontes: string[],
) {
  const t = (
    await c.query(
      `SELECT t.entidade_id,coalesce(p.fornecedor_id,t.parceiro_id) parceiro_id,p.natureza,'fornecedor'=ANY(a.papeis) fornecedor FROM fin_titulos t JOIN parceiros a ON a.id=t.parceiro_id
 LEFT JOIN cmp_pedidos p ON p.id IN (SELECT pedido_id FROM cmp_recebimentos WHERE t.origem_tipo='documento_fiscal' AND documento_fiscal_id::text=split_part(t.origem_id,'#',1) AND status='confirmado') OR (t.origem_tipo='pedido_compra' AND t.origem_id=p.id::text)
 WHERE t.id=$1 AND t.tipo='pagar'`,
      [id],
    )
  ).rows;
  for (const x of t)
    if (x.fornecedor || x.natureza)
      await validar(
        c,
        x.entidade_id,
        x.parceiro_id,
        x.natureza ?? "direto",
        fontes,
        "pagamento",
        dia,
      );
}
