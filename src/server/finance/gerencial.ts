import "server-only";
import { query } from "../db";
import type { Usuario } from "../auth";
import { idsEntidades } from "../entidades";
import { permite } from "@/lib/permissoes";
import { compararOrcamento, fluxoMensal, ratear, type Estagio, type Movimento } from "@/lib/finance/gerencial";

export class ErroGerencial extends Error {}
export const podeGerencial = (u: Usuario, a: "ver" | "orcar" | "conciliar") => permite(u.perfil, "fin.gerencial", a);
export function exigirGerencial(u: Usuario, a: "ver" | "orcar" | "conciliar") {
  if (!podeGerencial(u, a)) throw new ErroGerencial(a === "orcar" ? "Só a presidência e o administrador alteram o orçamento." : "Seu perfil não acessa o financeiro gerencial.");
}

const mesDe = (d: string) => `${d.slice(0, 7)}-01`;
type Peso = { chave: string; peso: number };

/**
 * Todas as despesas e receitas, cada valor no estágio em que está (pedido, nota sem título, título em aberto,
 * previsto da planilha ou realizado), com entidade, centro de custo, natureza, competência e data de caixa.
 * Pedidos e títulos de compra são repartidos pelos centros do rateio do pedido; os demais usam o próprio centro.
 * Lançamentos gerados por baixa de título não entram de novo: a baixa já está no estágio realizado.
 * Títulos de contrato e patrocínio (recorrentes) têm a competência de cada parcela no mês do vencimento; os demais
 * usam a competência do título (uma compra em 3 vezes é despesa do mês da compra).
 */
export async function movimentos(f: { entidade?: string | null } = {}): Promise<Movimento[]> {
  const [natPadrao, rateios, pedidos, docs, parcelas, baixas, lancs, entPadrao] = await Promise.all([
    query<{ n: string | null }>("SELECT natureza_padrao_id n FROM cmp_parametros WHERE id"),
    query<{ pedido_id: string; centro_custo_id: string; valor: number }>(
      `SELECT i.pedido_id, r.centro_custo_id, SUM(r.valor)::float valor FROM cmp_pedido_rateios r JOIN cmp_pedido_itens i ON i.id = r.pedido_item_id GROUP BY 1, 2`),
    // Pedido: parte ainda não faturada. Recebido por completo, não sobra compromisso de pedido.
    query<{ id: string; numero: string; entidade_id: string; data_pedido: string; residual: number; fornecedor: string }>(
      `SELECT p.id, p.numero, p.entidade_id, COALESCE(p.data_pedido, p.criado_em::date)::text data_pedido, COALESCE(pa.nome_fantasia, pa.nome) fornecedor,
              GREATEST(0, p.total - COALESCE((SELECT SUM(df.valor_total) FROM fin_documentos_fiscais df
                WHERE df.id IN (SELECT r.documento_fiscal_id FROM cmp_recebimentos r WHERE r.pedido_id = p.id AND r.status = 'confirmado')), 0))::float residual
       FROM cmp_pedidos p JOIN parceiros pa ON pa.id = p.fornecedor_id
       WHERE p.status IN ('aprovado', 'enviado') AND p.status_recebimento <> 'recebido' AND NOT EXISTS(SELECT 1 FROM fin_adiantamentos a JOIN fin_titulos t ON t.id=a.titulo_id WHERE a.pedido_id=p.id AND t.cancelado_em IS NULL)`),
    // Nota recebida, título ainda não gerado (pendente). "Dispensado" não é obrigação financeira.
    query<{ id: string; numero: string; entidade_id: string; data_emissao: string; valor: number; pedido_id: string | null; fornecedor: string }>(
      `SELECT df.id, df.numero, df.entidade_id, df.data_emissao::text data_emissao, df.valor_total::float valor, COALESCE(pa.nome_fantasia, pa.nome) fornecedor,
              (SELECT r.pedido_id FROM cmp_recebimentos r WHERE r.documento_fiscal_id = df.id AND r.status = 'confirmado' ORDER BY r.criado_em LIMIT 1)::text pedido_id
       FROM fin_documentos_fiscais df JOIN parceiros pa ON pa.id = df.fornecedor_id
       WHERE df.titulo_id IS NULL AND df.titulo_situacao = 'pendente'
         AND EXISTS (SELECT 1 FROM cmp_recebimentos r WHERE r.documento_fiscal_id = df.id AND r.status = 'confirmado')`),
    query<{ titulo_id: string; numero: string; tipo: "pagar" | "receber"; entidade_id: string; centro_custo_id: string; natureza_id: string; competencia: string;
      descricao: string; parcela: number; vencimento: string; saldo: number; pedido_id: string | null }>(
      `SELECT t.id titulo_id, t.numero, t.tipo, t.entidade_id, t.centro_custo_id, t.natureza_id, (CASE WHEN t.origem_tipo IN ('contrato', 'patrocinio') THEN date_trunc('month', p.vencimento)::date ELSE t.competencia END)::text competencia, t.descricao,
              p.numero parcela, p.vencimento::text vencimento,
              (p.valor - COALESCE((SELECT SUM(b.valor) FROM fin_baixas b WHERE b.parcela_id = p.id AND b.estornada_em IS NULL), 0))::float saldo,
              CASE WHEN t.origem_tipo='pedido_compra' THEN t.origem_id WHEN t.origem_tipo = 'documento_fiscal' THEN (SELECT r.pedido_id::text FROM cmp_recebimentos r WHERE r.documento_fiscal_id::text=split_part(t.origem_id,'#',1) AND r.status = 'confirmado' ORDER BY r.criado_em LIMIT 1) END pedido_id
       FROM fin_parcelas p JOIN fin_titulos t ON t.id = p.titulo_id WHERE t.cancelado_em IS NULL`),
    query<{ baixa_id: string; titulo_id: string; numero: string; tipo: "pagar" | "receber"; entidade_id: string; centro_custo_id: string; natureza_id: string; competencia: string;
      descricao: string; parcela: number; data_baixa: string; caixa: number; pedido_id: string | null }>(
      `SELECT b.id baixa_id, t.id titulo_id, t.numero, t.tipo, t.entidade_id, t.centro_custo_id, t.natureza_id, (CASE WHEN t.origem_tipo IN ('contrato', 'patrocinio') THEN date_trunc('month', p.vencimento)::date ELSE t.competencia END)::text competencia, t.descricao, p.numero parcela,
              b.data_baixa::text data_baixa, COALESCE(l.valor, b.valor + b.juros + b.multa - b.desconto)::float caixa,
              CASE WHEN t.origem_tipo='pedido_compra' THEN t.origem_id WHEN t.origem_tipo = 'documento_fiscal' THEN (SELECT r.pedido_id::text FROM cmp_recebimentos r WHERE r.documento_fiscal_id::text=split_part(t.origem_id,'#',1) AND r.status = 'confirmado' ORDER BY r.criado_em LIMIT 1) END pedido_id
       FROM fin_baixas b JOIN fin_parcelas p ON p.id = b.parcela_id JOIN fin_titulos t ON t.id = p.titulo_id LEFT JOIN lancamentos l ON l.id = b.lancamento_id
       WHERE b.estornada_em IS NULL`),
    // Lançamentos da planilha ou manuais (não os gerados por baixa de título).
    query<{ id: string; tipo: "receita" | "despesa"; descricao: string; documento: string | null; centro_custo_id: string | null; categoria_id: string | null;
      entidade_id: string | null; competencia: string | null; vencimento: string | null; pagamento: string | null; valor: number; situacao: string }>(
      `SELECT l.id, l.tipo, l.descricao, l.documento, l.centro_custo_id, l.categoria_id, sc.entidade_id, l.competencia::text competencia, l.vencimento::text vencimento,
              l.pagamento::text pagamento, l.valor::float valor, l.situacao
       FROM lancamentos l JOIN fin_lancamentos_escopo sc ON sc.id=l.id WHERE l.origem IS NULL AND l.situacao IN ('realizado', 'previsto')`),
    query<{ id: string }>("SELECT id FROM entidades WHERE nome_curto = 'CRAC' LIMIT 1"),
  ]);
  const natPed = natPadrao[0]?.n ?? null;
  // Histórico sem titularidade permanece sem entidade; não atribuir pelo nome.
  const pesos = new Map<string, Peso[]>();
  for (const r of rateios) pesos.set(r.pedido_id, [...(pesos.get(r.pedido_id) ?? []), { chave: r.centro_custo_id, peso: r.valor }]);
  const out: Movimento[] = [];
  const push = (base: Omit<Movimento, "centro_custo_id" | "valor">, valor: number, centro: string | null, pedidoId: string | null) => {
    if (!(Math.abs(valor) >= 0.005)) return;
    const p = pedidoId ? pesos.get(pedidoId) : undefined;
    if (p?.length) for (const r of ratear(valor, p)) { if (r.valor) out.push({ ...base, centro_custo_id: r.chave, valor: r.valor }); }
    else out.push({ ...base, centro_custo_id: centro, valor: Math.round(valor * 100) / 100 });
  };
  for (const p of pedidos) push({ estagio: "pedido", tipo: "despesa", origem_tipo: "pedido", origem_id: p.id, origem_numero: p.numero, descricao: `Pedido ${p.numero} · ${p.fornecedor}`,
    entidade_id: p.entidade_id, natureza_id: natPed, competencia: mesDe(p.data_pedido), data_fluxo: null, href: `/compras/pedidos/${p.id}` }, p.residual, null, p.id);
  for (const d of docs) push({ estagio: "sem_titulo", tipo: "despesa", origem_tipo: "documento_fiscal", origem_id: d.id, origem_numero: `NF ${d.numero}`, descricao: `Nota ${d.numero} · ${d.fornecedor} (sem título)`,
    entidade_id: d.entidade_id, natureza_id: natPed, competencia: mesDe(d.data_emissao), data_fluxo: null, href: d.pedido_id ? `/compras/pedidos/${d.pedido_id}` : null }, d.valor, null, d.pedido_id);
  for (const p of parcelas) push({ estagio: "titulo_aberto", tipo: p.tipo === "pagar" ? "despesa" : "receita", origem_tipo: "titulo", origem_id: p.titulo_id,
    origem_numero: `${p.numero} p.${p.parcela}`, descricao: p.descricao, entidade_id: p.entidade_id, natureza_id: p.natureza_id, competencia: mesDe(p.competencia),
    data_fluxo: p.vencimento, href: `/financeiro/titulos/${p.titulo_id}` }, p.saldo, p.centro_custo_id, p.pedido_id);
  for (const b of baixas) push({ estagio: "realizado", tipo: b.tipo === "pagar" ? "despesa" : "receita", origem_tipo: "baixa", origem_id: b.baixa_id,
    origem_numero: `${b.numero} p.${b.parcela}`, descricao: `Baixa · ${b.descricao}`, entidade_id: b.entidade_id, natureza_id: b.natureza_id, competencia: mesDe(b.competencia),
    data_fluxo: b.data_baixa, href: `/financeiro/titulos/${b.titulo_id}` }, b.caixa, b.centro_custo_id, b.pedido_id);
  for (const l of lancs) {
    const realizado = l.situacao === "realizado";
    const comp = l.competencia ?? l.pagamento ?? l.vencimento;
    if (!comp) continue;
    push({ estagio: (realizado ? "realizado" : "previsto") as Estagio, tipo: l.tipo, origem_tipo: "lancamento", origem_id: l.id, origem_numero: l.documento ?? "Lançamento",
      descricao: l.descricao, entidade_id: l.entidade_id, natureza_id: l.categoria_id, competencia: mesDe(comp), data_fluxo: realizado ? l.pagamento : l.vencimento,
      href: `/lancamentos/${l.id}` }, l.valor, l.centro_custo_id, null);
  }
  return f.entidade ? out.filter((m) => m.entidade_id === f.entidade) : out;
}

export type FiltroGerencial = { de: string; ate: string; entidade?: string | null; centro?: string | null };
const naCompetencia = (f: FiltroGerencial) => (m: { competencia: string }) => m.competencia >= mesDe(f.de) && m.competencia <= mesDe(f.ate);

/** Orçado x comprometido x realizado (despesas) por centro de custo e natureza no período de competência. */
export async function orcamentoComparado(u: Usuario, f: FiltroGerencial, porMes = false) {
  exigirGerencial(u, "ver");
  const ents=await idsEntidades(u); if(f.entidade&&!ents.includes(f.entidade))throw new ErroGerencial("Entidade fora do seu acesso.");
  const [movs, orc, nomes] = await Promise.all([
    movimentos({ entidade: f.entidade }).then(ms=>ms.filter(m=>m.entidade_id?ents.includes(m.entidade_id):u.perfil==="admin"&&!f.entidade)),
    query<{ centro_custo_id: string; natureza_id: string; competencia: string; valor: number }>(
      `SELECT centro_custo_id, natureza_id, competencia::text competencia, valor::float valor FROM fin_orcamento
       WHERE competencia BETWEEN $1 AND $2 AND ($3::uuid IS NULL OR entidade_id = $3::uuid) AND ($4::uuid IS NULL OR centro_custo_id = $4::uuid) AND entidade_id=ANY($5::uuid[])`,
      [mesDe(f.de), mesDe(f.ate), f.entidade ?? null, f.centro ?? null,ents]),
    nomesCadastro(),
  ]);
  const sel = movs.filter(naCompetencia(f)).filter((m) => !f.centro || m.centro_custo_id === f.centro);
  const chave = (x: { centro_custo_id: string | null; natureza_id: string | null; competencia: string }) => `${x.centro_custo_id}|${x.natureza_id}${porMes ? `|${x.competencia}` : ""}`;
  const linhas = compararOrcamento(porMes ? orc : orc.map((o) => ({ ...o, competencia: mesDe(f.de) })), porMes ? sel : sel.map((m) => ({ ...m, competencia: mesDe(f.de) })), chave)
    .map((l) => ({ ...l, centro: nomes.centros.get(l.centro_custo_id ?? "") ?? "Sem centro de custo", natureza: nomes.naturezas.get(l.natureza_id ?? "") ?? "Natureza a definir" }))
    .sort((a, b) => a.centro.localeCompare(b.centro, "pt-BR") || a.natureza.localeCompare(b.natureza, "pt-BR") || a.competencia.localeCompare(b.competencia));
  return { linhas, movimentos: sel };
}

/** As origens que compõem uma linha do orçamento (para rastrear o valor até o pedido, a nota, o título ou a baixa). */
export async function origensDaLinha(u: Usuario, f: FiltroGerencial & { natureza?: string | null; competencia?: string | null }) {
  exigirGerencial(u, "ver");
  const ents=await idsEntidades(u);if(f.entidade&&!ents.includes(f.entidade))throw new ErroGerencial("Entidade fora do seu acesso.");
  const movs = (await movimentos({ entidade: f.entidade })).filter(m=>m.entidade_id?ents.includes(m.entidade_id):u.perfil==="admin"&&!f.entidade).filter(naCompetencia(f))
    .filter((m) => m.tipo === "despesa" && (!f.centro || m.centro_custo_id === f.centro) && (f.natureza === undefined || (m.natureza_id ?? "") === (f.natureza ?? ""))
      && (!f.competencia || m.competencia === mesDe(f.competencia)));
  return movs.sort((a, b) => a.estagio.localeCompare(b.estagio) || a.competencia.localeCompare(b.competencia) || a.origem_numero.localeCompare(b.origem_numero));
}

/** Fluxo de caixa: realizado pela data de pagamento/recebimento; previsto pelo vencimento do que está em aberto. */
export async function fluxoCaixa(u: Usuario, f: FiltroGerencial, hoje: string) {
  exigirGerencial(u, "ver");
  const ents=await idsEntidades(u);if(f.entidade&&!ents.includes(f.entidade))throw new ErroGerencial("Entidade fora do seu acesso.");
  const movs = (await movimentos({ entidade: f.entidade })).filter(m=>m.entidade_id?ents.includes(m.entidade_id):u.perfil==="admin"&&!f.entidade).filter((m) => !f.centro || m.centro_custo_id === f.centro);
  const meses: string[] = [];
  for (let d = new Date(`${mesDe(f.de)}T12:00:00Z`); d.toISOString().slice(0, 7) <= f.ate.slice(0, 7); d.setUTCMonth(d.getUTCMonth() + 1)) meses.push(d.toISOString().slice(0, 7));
  // Saldo inicial: saldo das contas mais o realizado antes do período (todas as origens).
  const [ini] = await query<{ s: number; confirmado: boolean }>(
    `SELECT ((SELECT COALESCE(SUM(saldo_inicial), 0) FROM contas WHERE ativo AND entidade_id=ANY($3::uuid[]) AND ($2::uuid IS NULL OR entidade_id = $2::uuid) AND saldo_validado AND data_saldo_inicial < $1::date)
      + COALESCE((SELECT SUM(CASE WHEN l.tipo = 'receita' THEN l.valor ELSE -l.valor END) FROM lancamentos l JOIN fin_lancamentos_escopo sc ON sc.id=l.id LEFT JOIN contas c ON c.id=l.conta_id WHERE l.situacao = 'realizado' AND l.pagamento < $1 AND sc.entidade_id=ANY($3::uuid[]) AND ($2::uuid IS NULL OR sc.entidade_id=$2) AND (c.data_saldo_inicial IS NULL OR l.pagamento>=c.data_saldo_inicial)), 0))::float s,
      (SELECT count(*)>0 AND bool_and(saldo_validado AND verificada_em IS NOT NULL AND COALESCE(data_saldo_inicial<$1::date,false)) FROM contas WHERE ativo AND entidade_id=ANY($3::uuid[]) AND ($2::uuid IS NULL OR entidade_id=$2)) confirmado`,
    [mesDe(f.de), f.entidade ?? null,ents]);
  const usaSaldo = !f.centro && ini.confirmado;
  const tabela = fluxoMensal(movs, meses, hoje, usaSaldo ? ini.s : 0);
  const semData = movs.filter((m) => (m.estagio === "pedido" || m.estagio === "sem_titulo"));
  return { meses: tabela, saldoInicial: usaSaldo ? ini.s : null, semData: { total: Math.round(semData.reduce((a, m) => a + m.valor, 0) * 100) / 100, itens: semData } };
}

/** Totais por estágio e tipo (painel e relatórios). */
export function totaisPorEstagio(movs: Movimento[]) {
  const t: Record<string, number> = {};
  for (const m of movs) t[`${m.tipo}:${m.estagio}`] = Math.round(((t[`${m.tipo}:${m.estagio}`] ?? 0) + m.valor) * 100) / 100;
  return t;
}

export async function nomesCadastro() {
  const [cc, nat, ent] = await Promise.all([
    query<{ id: string; nome: string; codigo: string | null }>("SELECT id, nome, codigo FROM centros_custo ORDER BY codigo NULLS LAST, nome"),
    query<{ id: string; nome: string; tipo: string }>("SELECT id, nome, tipo FROM categorias ORDER BY tipo, nome"),
    query<{ id: string; nome: string }>("SELECT id, COALESCE(nome_curto, nome) nome FROM entidades ORDER BY nome"),
  ]);
  return {
    centros: new Map(cc.map((c) => [c.id, c.codigo ? `${c.codigo} · ${c.nome}` : c.nome])), naturezas: new Map(nat.map((n) => [n.id, n.nome])),
    entidades: new Map(ent.map((e) => [e.id, e.nome])), listas: { centros: cc, naturezas: nat, entidades: ent },
  };
}
