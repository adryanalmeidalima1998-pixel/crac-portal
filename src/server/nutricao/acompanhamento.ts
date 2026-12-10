import "server-only";
import { z } from "zod";
import { one, query, transaction } from "../db";
import type { Usuario } from "../auth";
import { proximoNumero } from "../numeracao";
import { disponivelTravado, inserirMovimento } from "../estoque";
import { criarRequisicao, ErroCompras } from "../compras/requisicoes";
import { idsEntidades } from "../entidades";
import { ErroNutricao, UUID, alocarFEFO, chaveDerivada, exigir, historico, hoje, lerHistorico, parametros, pode, saldos } from "./comum";
import { hidratacao, imc } from "@/lib/nutricao/regras";
import { conferirDisponivel } from "@/lib/estoque/regras";

/**
 * Dados individuais (avaliações, composição corporal, planos alimentares, hidratação e suplementação de cada
 * atleta): só perfis profissionais ("individual" / "dispensar"). A cozinha não chega aqui: toda função confere.
 */
const opc = (max: number) => z.string().trim().max(max).optional().nullable().transform((v) => v || null);
const num = (min: number, max: number) => z.union([z.literal(""), z.null(), z.undefined(), z.coerce.number().min(min).max(max)]).optional().transform((v) => (typeof v === "number" ? v : null));
const int = (min: number, max: number) => z.union([z.literal(""), z.null(), z.undefined(), z.coerce.number().int().min(min).max(max)]).optional().transform((v) => (typeof v === "number" ? v : null));
const data = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida.");

async function atletaExiste(id: number) {
  if (!(await one("SELECT 1 FROM squad WHERE id = $1", [id]))) throw new ErroNutricao("Atleta não encontrado no elenco.");
}

export async function listarAtletas(u: Usuario) {
  exigir(u, "individual", "Dados individuais: só para os profissionais da nutrição e da saúde.");
  return query<{ id: number; nome: string; posicao: string | null; ativo: boolean; ultima_avaliacao: string | null; peso: number | null; gordura: number | null;
    plano: string | null; hidratacao_alerta: boolean; dispensacoes_pendentes: number }>(
    `SELECT s.id, s.nome, s.posicao, COALESCE(s.ativo, true) ativo,
            (SELECT to_char(MAX(a.data),'YYYY-MM-DD') FROM nut_avaliacoes a WHERE a.atleta_id = s.id) ultima_avaliacao,
            (SELECT a.peso_kg::float FROM nut_avaliacoes a WHERE a.atleta_id = s.id ORDER BY a.data DESC, a.criado_em DESC LIMIT 1) peso,
            (SELECT a.gordura_pct::float FROM nut_avaliacoes a WHERE a.atleta_id = s.id ORDER BY a.data DESC, a.criado_em DESC LIMIT 1) gordura,
            (SELECT p.objetivo FROM nut_planos p WHERE p.atleta_id = s.id AND p.status = 'ativo') plano,
            EXISTS (SELECT 1 FROM nut_hidratacao h WHERE h.atleta_id = s.id AND h.data >= (now() AT TIME ZONE 'America/Sao_Paulo')::date - 7
                    AND (h.peso_pre_kg - h.peso_pos_kg) / h.peso_pre_kg > 0.02) hidratacao_alerta,
            (SELECT COUNT(*) FROM nut_dispensacoes d WHERE d.atleta_id = s.id AND d.status = 'pendente')::int dispensacoes_pendentes
     FROM squad s ORDER BY COALESCE(s.ativo, true) DESC, s.nome`);
}

export async function obterAtleta(u: Usuario, id: number) {
  exigir(u, "individual", "Dados individuais: só para os profissionais da nutrição e da saúde.");
  const a = await one<{ id: number; nome: string; posicao: string | null; altura: number | null; peso: number | null; data_nascimento: string | null }>(
    "SELECT id, nome, posicao, altura::float altura, peso::float peso, to_char(data_nascimento,'YYYY-MM-DD') data_nascimento FROM squad WHERE id = $1", [id]);
  if (!a) return null;
  const [avaliacoes, planos, hid, disp, hist] = await Promise.all([
    query<{ id: string; data: string; peso_kg: number | null; estatura_cm: number | null; gordura_pct: number | null; massa_magra_kg: number | null; massa_muscular_kg: number | null;
      soma_dobras_mm: number | null; metodo: string | null; observacao: string | null; autor: string | null }>(
      `SELECT a.id, to_char(a.data,'YYYY-MM-DD') data, a.peso_kg::float peso_kg, a.estatura_cm::float estatura_cm, a.gordura_pct::float gordura_pct, a.massa_magra_kg::float massa_magra_kg,
              a.massa_muscular_kg::float massa_muscular_kg, a.soma_dobras_mm::float soma_dobras_mm, a.metodo, a.observacao, us.nome autor
       FROM nut_avaliacoes a LEFT JOIN usuarios us ON us.id = a.criado_por WHERE a.atleta_id = $1 ORDER BY a.data DESC, a.criado_em DESC`, [id]),
    query<{ id: string; inicio: string; fim: string | null; objetivo: string; kcal: number | null; proteina_g: number | null; carboidrato_g: number | null; gordura_g: number | null;
      hidratacao_ml: number | null; orientacoes: string | null; status: string; autor: string | null }>(
      `SELECT p.id, to_char(p.inicio,'YYYY-MM-DD') inicio, to_char(p.fim,'YYYY-MM-DD') fim, p.objetivo, p.kcal, p.proteina_g, p.carboidrato_g, p.gordura_g, p.hidratacao_ml,
              p.orientacoes, p.status, us.nome autor FROM nut_planos p LEFT JOIN usuarios us ON us.id = p.criado_por WHERE p.atleta_id = $1 ORDER BY p.status = 'ativo' DESC, p.inicio DESC`, [id]),
    query<{ id: string; data: string; sessao: string; duracao_min: number; peso_pre_kg: number; peso_pos_kg: number; ingestao_ml: number; urina_ml: number; cor_urina: number | null; observacao: string | null }>(
      `SELECT id, to_char(data,'YYYY-MM-DD') data, sessao, duracao_min, peso_pre_kg::float peso_pre_kg, peso_pos_kg::float peso_pos_kg, ingestao_ml, urina_ml, cor_urina, observacao
       FROM nut_hidratacao WHERE atleta_id = $1 ORDER BY data DESC, criado_em DESC LIMIT 60`, [id]),
    pode(u, "dispensar") ? listarDispensacoes(u, { atleta: id, todas: true }) : Promise.resolve([]),
    lerHistorico("atleta", String(id)),
  ]);
  return {
    ...a, avaliacoes: avaliacoes.map((x) => ({ ...x, imc: imc(x.peso_kg, x.estatura_cm) })), planos,
    hidratacao: hid.map((h) => ({ ...h, ...hidratacao(h) })), dispensacoes: disp, historico: hist, pode_dispensar: pode(u, "dispensar"),
  };
}

export const AvaliacaoEntrada = z.object({
  data, peso_kg: num(30, 200), estatura_cm: num(120, 230), gordura_pct: num(2, 50), massa_magra_kg: num(20, 150), massa_muscular_kg: num(10, 120), soma_dobras_mm: num(10, 400),
  metodo: z.enum(["dobras", "bioimpedancia", "dexa", "outro"]).optional().nullable().or(z.literal("")).transform((v) => v || null),
  observacao: opc(2000), chave_envio: z.string().uuid(),
});
export async function registrarAvaliacao(u: Usuario, atletaId: number, d: z.infer<typeof AvaliacaoEntrada>) {
  exigir(u, "individual", "Dados individuais: só para os profissionais da nutrição e da saúde.");
  if (d.peso_kg == null && d.gordura_pct == null && d.massa_magra_kg == null && d.massa_muscular_kg == null) throw new ErroNutricao("Informe ao menos peso ou um dado de composição corporal.");
  if (d.data > hoje()) throw new ErroNutricao("A avaliação não pode ter data futura.");
  await atletaExiste(atletaId);
  return transaction(async (c) => {
    const ja = (await c.query<{ id: string }>("SELECT id FROM nut_avaliacoes WHERE chave_envio = $1", [d.chave_envio])).rows[0];
    if (ja) return ja.id;
    const id = (await c.query<{ id: string }>(
      `INSERT INTO nut_avaliacoes (atleta_id, data, peso_kg, estatura_cm, gordura_pct, massa_magra_kg, massa_muscular_kg, soma_dobras_mm, metodo, observacao, chave_envio, criado_por)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`,
      [atletaId, d.data, d.peso_kg, d.estatura_cm, d.gordura_pct, d.massa_magra_kg, d.massa_muscular_kg, d.soma_dobras_mm, d.metodo, d.observacao, d.chave_envio, u.id])).rows[0].id;
    await historico(c, u, "atleta", String(atletaId), "avaliacao", { data: d.data });
    return id;
  });
}

export const PlanoEntrada = z.object({
  inicio: data, fim: data.optional().nullable().or(z.literal("")).transform((v) => v || null),
  objetivo: z.enum(["manutencao", "ganho_massa", "reducao_gordura", "recuperacao", "outro"]),
  kcal: int(800, 8000), proteina_g: int(0, 600), carboidrato_g: int(0, 1500), gordura_g: int(0, 400), hidratacao_ml: int(0, 10000),
  orientacoes: opc(8000), chave_envio: z.string().uuid(),
});
/** Novo plano: o ativo anterior é encerrado na mesma transação (um ativo por atleta). */
export async function registrarPlano(u: Usuario, atletaId: number, d: z.infer<typeof PlanoEntrada>) {
  exigir(u, "individual", "Dados individuais: só para os profissionais da nutrição e da saúde.");
  if (d.fim && d.fim < d.inicio) throw new ErroNutricao("O fim é anterior ao início.");
  await atletaExiste(atletaId);
  return transaction(async (c) => {
    const ja = (await c.query<{ id: string }>("SELECT id FROM nut_planos WHERE chave_envio = $1", [d.chave_envio])).rows[0];
    if (ja) return ja.id;
    await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [`nut_plano:${atletaId}`]);
    const ant = await c.query<{ id: string }>("UPDATE nut_planos SET status = 'encerrado', fim = COALESCE(fim, $2::date) WHERE atleta_id = $1 AND status = 'ativo' RETURNING id", [atletaId, d.inicio]);
    const id = (await c.query<{ id: string }>(
      `INSERT INTO nut_planos (atleta_id, inicio, fim, objetivo, kcal, proteina_g, carboidrato_g, gordura_g, hidratacao_ml, orientacoes, chave_envio, criado_por)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`,
      [atletaId, d.inicio, d.fim, d.objetivo, d.kcal, d.proteina_g, d.carboidrato_g, d.gordura_g, d.hidratacao_ml, d.orientacoes, d.chave_envio, u.id])).rows[0].id;
    await historico(c, u, "atleta", String(atletaId), "plano", { objetivo: d.objetivo, encerrou: ant.rows.map((r) => r.id) });
    return id;
  });
}

export const HidratacaoEntrada = z.object({
  data, sessao: z.enum(["treino", "jogo", "outro"]), duracao_min: z.coerce.number().int().min(1).max(600),
  peso_pre_kg: z.coerce.number().min(30).max(200), peso_pos_kg: z.coerce.number().min(30).max(200),
  ingestao_ml: z.coerce.number().int().min(0).max(10000).default(0), urina_ml: z.coerce.number().int().min(0).max(5000).default(0),
  cor_urina: int(1, 8), observacao: opc(1000), chave_envio: z.string().uuid(),
});
export async function registrarHidratacao(u: Usuario, atletaId: number, d: z.infer<typeof HidratacaoEntrada>) {
  exigir(u, "individual", "Dados individuais: só para os profissionais da nutrição e da saúde.");
  if (Math.abs(d.peso_pre_kg - d.peso_pos_kg) / d.peso_pre_kg > 0.08) throw new ErroNutricao("Diferença de peso acima de 8%: confira os valores.");
  await atletaExiste(atletaId);
  return transaction(async (c) => {
    const ja = (await c.query<{ id: string }>("SELECT id FROM nut_hidratacao WHERE chave_envio = $1", [d.chave_envio])).rows[0];
    if (ja) return ja.id;
    const id = (await c.query<{ id: string }>(
      `INSERT INTO nut_hidratacao (atleta_id, data, sessao, duracao_min, peso_pre_kg, peso_pos_kg, ingestao_ml, urina_ml, cor_urina, observacao, chave_envio, criado_por)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`,
      [atletaId, d.data, d.sessao, d.duracao_min, d.peso_pre_kg, d.peso_pos_kg, d.ingestao_ml, d.urina_ml, d.cor_urina, d.observacao, d.chave_envio, u.id])).rows[0].id;
    await historico(c, u, "atleta", String(atletaId), "hidratacao", { data: d.data, ...hidratacao(d) });
    return id;
  });
}

// ---------------------------------------------------------------- suplementação

/** Saldo dos suplementos (itens do catálogo na categoria Suplemento) no local configurado e no almoxarifado. */
export async function saldoSuplementos(u: Usuario) {
  exigir(u, "dispensar", "Suplementação: só para os profissionais da nutrição e da saúde.");
  const prm = await parametros();
  const itens = await query<{ id: string; codigo: string; descricao: string; unidade: string; controla_lote: boolean; controla_validade: boolean; custo_referencia: number | null }>(
    "SELECT id, codigo, descricao, unidade, controla_lote, controla_validade, custo_referencia::float custo_referencia FROM est_itens WHERE ativo AND lower(COALESCE(categoria,'')) LIKE 'suplement%' ORDER BY descricao");
  const locais = [prm.local_suplementos_id, prm.local_almoxarifado_id].filter(Boolean) as string[];
  const s = await saldos(itens.map((i) => i.id), locais);
  const pend = new Map((await query<{ item_id: string; q: number }>("SELECT item_id, SUM(quantidade)::float q FROM nut_dispensacoes WHERE status = 'pendente' GROUP BY item_id")).map((x) => [x.item_id, x.q]));
  const validade = new Map((await query<{ item_id: string; v: string }>(
    `SELECT item_id, to_char(MIN(validade),'YYYY-MM-DD') v FROM est_movimentos WHERE local_id = $1 AND validade IS NOT NULL AND tipo IN ('entrada','ajuste_entrada')
       AND NOT EXISTS (SELECT 1 FROM est_movimentos e WHERE e.estorno_de = est_movimentos.id) GROUP BY item_id`, [prm.local_suplementos_id])).map((x) => [x.item_id, x.v]));
  return {
    parametros: prm,
    itens: itens.map((i) => ({
      ...i, saldo_local: prm.local_suplementos_id ? s.get(`${i.id}:${prm.local_suplementos_id}`)?.disponivel ?? 0 : 0,
      saldo_almox: prm.local_almoxarifado_id ? s.get(`${i.id}:${prm.local_almoxarifado_id}`)?.disponivel ?? 0 : 0,
      prescrito_pendente: pend.get(i.id) ?? 0, validade_proxima: validade.get(i.id) ?? null,
    })),
  };
}

/** Pedido de insumos de suplementação: requisição no fluxo existente de Compras. */
export async function solicitarSuplementos(u: Usuario, itens: { item_id: string; quantidade: number }[], justificativa: string, chave: string) {
  exigir(u, "dispensar", "Suplementação: só para os profissionais da nutrição e da saúde.");
  const prm = await parametros();
  const area = prm.centro_custo_id ?? (await one<{ id: string }>("SELECT id FROM centros_custo WHERE codigo = 'SAU' AND ativo"))?.id;
  if (!area) throw new ErroNutricao("Informe o centro de custo da alimentação em Nutrição > Configuração.");
  const validos = itens.filter((i) => i.quantidade > 0);
  if (!validos.length) throw new ErroNutricao("Informe a quantidade de ao menos um suplemento.");
  const cat = new Map((await query<{ id: string; descricao: string; unidade: string; custo: number | null }>(
    "SELECT id, descricao, unidade, custo_referencia::float custo FROM est_itens WHERE id = ANY($1::uuid[]) AND ativo", [validos.map((i) => i.item_id)])).map((x) => [x.id, x]));
  const ent = (await one<{ id: string }>("SELECT id FROM entidades WHERE id = ANY($1::uuid[]) AND ativa ORDER BY tipo = 'clube' DESC LIMIT 1", [await idsEntidades(u)]))?.id;
  if (!ent) throw new ErroNutricao("Seu usuário não está vinculado a nenhuma entidade.");
  try {
    return await criarRequisicao(u, {
      entidade_id: ent, area_id: area, data_necessidade: hoje(), prioridade: "normal",
      justificativa: justificativa.trim().length >= 5 ? justificativa.trim() : "Reposição de suplementos da nutrição.",
      itens: validos.map((i) => {
        const it = cat.get(i.item_id);
        if (!it) throw new ErroNutricao("Suplemento fora do catálogo.");
        return { item_id: i.item_id, descricao: it.descricao, unidade: it.unidade, quantidade: i.quantidade, valor_unitario_estimado: it.custo, centro_custo_id: area,
          justificativa: null, data_necessidade: null, usar_estoque: false, local_atendimento_id: null };
      }),
      chave_envio: chave,
    }, true);
  } catch (e) {
    if (e instanceof ErroCompras) throw new ErroNutricao(e.message);
    throw e;
  }
}

export const DispensacaoEntrada = z.object({
  atleta_id: z.coerce.number().int().positive("Escolha o atleta."),
  item_id: z.string().uuid("Escolha o suplemento."),
  quantidade: z.coerce.number().positive("Quantidade precisa ser maior que zero.").max(9999),
  posologia: opc(300),
  chave_envio: z.string().uuid(),
});
/** Prescreve (registra) a dispensação. A baixa do estoque fica para a entrega confirmada. */
export async function registrarDispensacao(u: Usuario, d: z.infer<typeof DispensacaoEntrada>) {
  exigir(u, "dispensar", "Suplementação: só para os profissionais da nutrição e da saúde.");
  const prm = await parametros();
  if (!prm.local_suplementos_id) throw new ErroNutricao("Configure o local dos suplementos em Nutrição > Configuração.");
  await atletaExiste(d.atleta_id);
  return transaction(async (c) => {
    const ja = (await c.query<{ id: string }>("SELECT id FROM nut_dispensacoes WHERE chave_envio = $1", [d.chave_envio])).rows[0];
    if (ja) return ja.id;
    if (!(await c.query("SELECT 1 FROM est_itens WHERE id = $1 AND ativo", [d.item_id])).rowCount) throw new ErroNutricao("Suplemento inativo.");
    const numero = await proximoNumero(c, "DS", Number(hoje().slice(0, 4)));
    const id = (await c.query<{ id: string }>(
      "INSERT INTO nut_dispensacoes (numero, atleta_id, item_id, local_id, quantidade, posologia, chave_envio, criado_por) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id",
      [numero, d.atleta_id, d.item_id, prm.local_suplementos_id, d.quantidade, d.posologia, d.chave_envio, u.id])).rows[0].id;
    await historico(c, u, "dispensacao", id, "registrar", { numero, atleta: d.atleta_id, quantidade: d.quantidade });
    return id;
  });
}

/** Entrega confirmada: só aqui o estoque baixa (motivo dispensação), uma vez. A mesma confirmação reenviada não baixa de novo. */
export async function confirmarEntregaDispensacao(u: Usuario, id: string, recebidoPor: string, chave: string) {
  exigir(u, "dispensar", "Suplementação: só para os profissionais da nutrição e da saúde.");
  if (recebidoPor.trim().length < 2) throw new ErroNutricao("Informe quem recebeu.");
  if (!UUID.test(id)) throw new ErroNutricao("Dispensação não encontrada.");
  return transaction(async (c) => {
    const d = (await c.query<{ numero: string; atleta_id: number; atleta: string; item_id: string; local_id: string; quantidade: number; status: string; unidade: string; controla_lote: boolean; custo: number | null }>(
      `SELECT d.numero, d.atleta_id, s.nome atleta, d.item_id, d.local_id, d.quantidade::float quantidade, d.status, i.unidade, i.controla_lote, i.custo_referencia::float custo
       FROM nut_dispensacoes d JOIN squad s ON s.id = d.atleta_id JOIN est_itens i ON i.id = d.item_id WHERE d.id = $1 FOR UPDATE OF d`, [id])).rows[0];
    if (!d) throw new ErroNutricao("Dispensação não encontrada.");
    if (d.status === "entregue") return { repetido: true };
    if (d.status === "cancelada") throw new ErroNutricao("Dispensação cancelada.");
    const s = await disponivelTravado(c, d.item_id, d.local_id);
    const e = conferirDisponivel(d.quantidade, s.disponivel, d.unidade);
    if (e) throw new ErroNutricao(e);
    const lotes = await alocarFEFO(c, d.item_id, d.local_id, d.quantidade, d.controla_lote);
    let primeiro: string | null = null;
    for (const [k, l] of lotes.entries()) {
      const m = await inserirMovimento(c, u, {
        item_id: d.item_id, local_id: d.local_id, tipo: "saida", quantidade: l.quantidade, data_movimento: hoje(), origem_tipo: "baixa", origem_id: id,
        motivo: "dispensacao", destino_tipo: "dispensacao", destino_descricao: `${d.atleta} (${d.numero})`.slice(0, 200), lote: l.lote, validade: l.validade,
        custo_unitario: d.custo, chave_envio: chaveDerivada(chave, k),
      });
      primeiro ??= m.id;
    }
    await c.query("UPDATE nut_dispensacoes SET status = 'entregue', movimento_id = $2, entregue_em = now(), entregue_por = $3, recebido_por = $4, lote = $5 WHERE id = $1",
      [id, primeiro, u.id, recebidoPor.trim().slice(0, 120), lotes.map((l) => l.lote).filter(Boolean).join(", ") || null]);
    await historico(c, u, "dispensacao", id, "entregar", { numero: d.numero, recebido_por: recebidoPor.trim() }, chave);
    return { repetido: false };
  });
}

export async function cancelarDispensacao(u: Usuario, id: string, motivo: string) {
  exigir(u, "dispensar", "Suplementação: só para os profissionais da nutrição e da saúde.");
  if (motivo.trim().length < 5) throw new ErroNutricao("Explique o motivo.");
  await transaction(async (c) => {
    const r = await c.query("UPDATE nut_dispensacoes SET status = 'cancelada', motivo_cancelamento = $2 WHERE id = $1 AND status = 'pendente' RETURNING numero", [id, motivo.trim().slice(0, 500)]);
    if (!r.rowCount) throw new ErroNutricao("Só a dispensação pendente pode ser cancelada.");
    await historico(c, u, "dispensacao", id, "cancelar", { motivo: motivo.trim() });
  });
}

export async function listarDispensacoes(u: Usuario, f: { atleta?: number; todas?: boolean } = {}) {
  exigir(u, "dispensar", "Suplementação: só para os profissionais da nutrição e da saúde.");
  const p: unknown[] = [];
  const w: string[] = [];
  if (f.atleta) { p.push(f.atleta); w.push(`d.atleta_id = $${p.length}`); }
  if (!f.todas) w.push("(d.status = 'pendente' OR d.criado_em > now() - interval '30 days')");
  return query<{ id: string; numero: string; atleta_id: number; atleta: string; item: string; unidade: string; quantidade: number; posologia: string | null; status: string;
    lote: string | null; recebido_por: string | null; entregue_em: string | null; movimento: string | null; criado_em: string }>(
    `SELECT d.id, d.numero, d.atleta_id, s.nome atleta, i.descricao item, i.unidade, d.quantidade::float quantidade, d.posologia, d.status, d.lote, d.recebido_por,
            to_char(d.entregue_em AT TIME ZONE 'America/Sao_Paulo','DD/MM/YYYY HH24:MI') entregue_em, m.numero movimento,
            to_char(d.criado_em AT TIME ZONE 'America/Sao_Paulo','DD/MM/YYYY') criado_em
     FROM nut_dispensacoes d JOIN squad s ON s.id = d.atleta_id JOIN est_itens i ON i.id = d.item_id LEFT JOIN est_movimentos m ON m.id = d.movimento_id
     ${w.length ? "WHERE " + w.join(" AND ") : ""} ORDER BY d.status = 'pendente' DESC, d.criado_em DESC LIMIT 500`, p);
}
