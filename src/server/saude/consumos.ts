import "server-only";
import { z } from "zod";
import { query, transaction } from "../db";
import type { Usuario } from "../auth";
import { proximoNumero } from "../numeracao";
import { disponivelTravado, inserirMovimento } from "../estoque";
import { conferirDisponivel } from "@/lib/estoque/regras";
import { alocarFEFO, chaveDerivada } from "../nutricao/comum";
import { ErroSaude, podeSaude } from "./disponibilidade";

/**
 * Consumo de materiais do DM (curativos, fitas, medicamentos de uso no atendimento) baixando o estoque.
 * O consumo fica do lado do DM e pode apontar o caso; a movimentação de estoque leva só item, quantidade, local,
 * motivo "consumo" e destino "Departamento médico (CM-...)", sem atleta nem informação clínica. A baixa acontece
 * uma vez, na confirmação, pelo serviço de movimentação do Estoque (saldo travado, lotes por vencimento).
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const hoje = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
function exigir(u: Usuario) {
  if (!podeSaude(u, "materiais")) throw new ErroSaude("Materiais do DM: só o departamento médico e o administrador.");
}

export const ConsumoEntrada = z.object({
  data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data."),
  local_id: z.string().uuid("Escolha o local de estoque."),
  caso_id: z.union([z.literal(""), z.null(), z.coerce.number().int().positive()]).optional().transform((v) => (typeof v === "number" ? v : null)),
  observacao: z.string().trim().max(500).optional().nullable().transform((v) => v || null),
  itens: z.array(z.object({ item_id: z.string().uuid(), quantidade: z.coerce.number().positive("Quantidade maior que zero.").max(1e6) })).min(1, "Inclua ao menos um item."),
  chave_envio: z.string().uuid(),
});

export async function criarConsumo(u: Usuario, d: z.infer<typeof ConsumoEntrada>) {
  exigir(u);
  if (new Set(d.itens.map((i) => i.item_id)).size !== d.itens.length) throw new ErroSaude("O mesmo item aparece duas vezes: some as quantidades numa linha só.");
  return transaction(async (c) => {
    const ja = (await c.query<{ id: string }>("SELECT id FROM dm_consumos WHERE chave_envio = $1", [d.chave_envio])).rows[0];
    if (ja) return ja.id;
    if (!(await c.query("SELECT 1 FROM est_locais WHERE id = $1 AND ativo", [d.local_id])).rowCount) throw new ErroSaude("Local de estoque não encontrado.");
    if (d.caso_id && !(await c.query("SELECT 1 FROM dm_cases WHERE id = $1", [d.caso_id])).rowCount) throw new ErroSaude("Caso não encontrado.");
    const ok = (await c.query("SELECT id FROM est_itens WHERE id = ANY($1::uuid[]) AND ativo", [d.itens.map((i) => i.item_id)])).rowCount;
    if (ok !== d.itens.length) throw new ErroSaude("Item de estoque não encontrado.");
    const numero = await proximoNumero(c, "CM", Number(d.data.slice(0, 4)));
    const id = (await c.query<{ id: string }>(
      "INSERT INTO dm_consumos (numero, data, local_id, caso_id, observacao, chave_envio, criado_por) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id",
      [numero, d.data, d.local_id, d.caso_id, d.observacao, d.chave_envio, u.id])).rows[0].id;
    for (const i of d.itens) await c.query("INSERT INTO dm_consumo_itens (consumo_id, item_id, quantidade) VALUES ($1,$2,$3)", [id, i.item_id, i.quantidade]);
    await c.query("INSERT INTO auditoria (usuario_id, acao, alvo, detalhes) VALUES ($1,'saude.consumo.criar',$2,$3)", [u.id, id, JSON.stringify({ numero })]);
    return id;
  });
}

/** Confirma o consumo e baixa o estoque, uma vez. Confirmar de novo não baixa outra vez. */
export async function confirmarConsumo(u: Usuario, id: string) {
  exigir(u);
  if (!UUID.test(id)) throw new ErroSaude("Consumo não encontrado.");
  return transaction(async (c) => {
    const k = (await c.query<{ numero: string; status: string; local_id: string; data: string; chave_envio: string }>(
      "SELECT numero, status, local_id, data::text data, chave_envio FROM dm_consumos WHERE id = $1 FOR UPDATE", [id])).rows[0];
    if (!k) throw new ErroSaude("Consumo não encontrado.");
    if (k.status === "confirmado") return { repetido: true };
    if (k.status !== "rascunho") throw new ErroSaude("Consumo cancelado.");
    const itens = (await c.query<{ item_id: string; quantidade: number; unidade: string; nome: string; controla_lote: boolean; custo: number | null }>(
      `SELECT ci.item_id, ci.quantidade::float quantidade, i.unidade, i.descricao nome, i.controla_lote, i.custo_referencia::float custo
       FROM dm_consumo_itens ci JOIN est_itens i ON i.id = ci.item_id WHERE ci.consumo_id = $1 ORDER BY ci.item_id`, [id])).rows;
    for (const it of itens) {
      const s = await disponivelTravado(c, it.item_id, k.local_id);
      const e = conferirDisponivel(it.quantidade, s.disponivel, it.unidade);
      if (e) throw new ErroSaude(`${it.nome}: ${e}`);
      const lotes = await alocarFEFO(c, it.item_id, k.local_id, it.quantidade, it.controla_lote);
      for (const [n, l] of lotes.entries()) {
        await inserirMovimento(c, u, {
          item_id: it.item_id, local_id: k.local_id, tipo: "saida", quantidade: l.quantidade, data_movimento: k.data > hoje() ? hoje() : k.data,
          origem_tipo: "baixa", origem_id: id, motivo: "consumo", destino_tipo: "outro", destino_descricao: `Departamento médico (${k.numero})`,
          lote: l.lote, validade: l.validade, custo_unitario: it.custo, chave_envio: chaveDerivada(k.chave_envio, it.item_id, n),
        });
      }
    }
    await c.query("UPDATE dm_consumos SET status = 'confirmado', confirmado_por = $2, confirmado_em = now() WHERE id = $1", [id, u.id]);
    await c.query("INSERT INTO auditoria (usuario_id, acao, alvo, detalhes) VALUES ($1,'saude.consumo.confirmar',$2,$3)", [u.id, id, JSON.stringify({ numero: k.numero, itens: itens.length })]);
    return { repetido: false };
  });
}

export async function cancelarConsumo(u: Usuario, id: string, motivo: string) {
  exigir(u);
  if (motivo.trim().length < 5) throw new ErroSaude("Explique o motivo.");
  if (!UUID.test(id)) throw new ErroSaude("Consumo não encontrado.");
  await transaction(async (c) => {
    const r = await c.query("UPDATE dm_consumos SET status = 'cancelado', motivo_cancelamento = $2 WHERE id = $1 AND status = 'rascunho'", [id, motivo.trim().slice(0, 500)]);
    if (!r.rowCount) throw new ErroSaude("Só o consumo em rascunho pode ser cancelado (o confirmado se corrige com estorno no Estoque).");
    await c.query("INSERT INTO auditoria (usuario_id, acao, alvo, detalhes) VALUES ($1,'saude.consumo.cancelar',$2,$3)", [u.id, id, JSON.stringify({ motivo: motivo.trim() })]);
  });
}

export async function listarConsumos(u: Usuario) {
  exigir(u);
  return query<{ id: string; numero: string; data: string; local: string; status: string; atleta_id: number | null; caso: string | null; itens: string; criado_por: string | null }>(
    `SELECT k.id, k.numero, k.data::text data, l.nome local, k.status, c.atleta_id, CASE WHEN c.id IS NULL THEN NULL ELSE c.jogador || ' · ' || COALESCE(NULLIF(c.hd_texto,''), c.diagnostico, '') END caso,
            (SELECT string_agg(i.descricao || ' (' || trim(to_char(ci.quantidade, 'FM999G990D###')) || ' ' || i.unidade || ')', ', ' ORDER BY i.descricao) FROM dm_consumo_itens ci JOIN est_itens i ON i.id = ci.item_id WHERE ci.consumo_id = k.id) itens,
            us.nome criado_por
     FROM dm_consumos k JOIN est_locais l ON l.id = k.local_id LEFT JOIN dm_cases c ON c.id = k.caso_id LEFT JOIN usuarios us ON us.id = k.criado_por
     ORDER BY k.criado_em DESC LIMIT 200`);
}

export async function opcoesConsumo(u: Usuario) {
  exigir(u);
  const [locais, itens, casos, param] = await Promise.all([
    query<{ id: string; nome: string }>("SELECT id, nome FROM est_locais WHERE ativo ORDER BY nome"),
    query<{ id: string; nome: string; unidade: string }>("SELECT id, descricao nome, unidade FROM est_itens WHERE ativo ORDER BY descricao"),
    query<{ id: number; rotulo: string }>("SELECT id, jogador || COALESCE(' · ' || NULLIF(hd_texto,''), ' · ' || diagnostico, '') rotulo FROM dm_cases ORDER BY jogador"),
    query<{ local_id: string | null }>("SELECT local_id FROM dm_parametros WHERE id"),
  ]);
  return { locais, itens, casos, local_padrao: param[0]?.local_id ?? null };
}

export async function definirLocalDm(u: Usuario, localId: string) {
  exigir(u);
  if (!UUID.test(localId)) throw new ErroSaude("Escolha o local.");
  await transaction(async (c) => {
    if (!(await c.query("SELECT 1 FROM est_locais WHERE id = $1 AND ativo", [localId])).rowCount) throw new ErroSaude("Local não encontrado.");
    await c.query("UPDATE dm_parametros SET local_id = $1, atualizado_por = $2, atualizado_em = now() WHERE id", [localId, u.id]);
    await c.query("UPDATE pendencias_configuracao SET resolvida_em = now(), resolvida_por = $1 WHERE chave = 'local_dm' AND resolvida_em IS NULL", [u.id]).catch(() => {});
  });
}
