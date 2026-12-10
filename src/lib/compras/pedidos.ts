/**
 * Regras puras do pedido de compra: dinheiro exato (centavos inteiros, BigInt onde multiplica),
 * rateio entre centros de custo, regra de cotação, regra de pedido direto, saldo autorizado das
 * requisições e quem pode o quê. Sem banco, para servidor, formulário e testes.
 */
import { alcadaCobre, type Alcada } from "./requisicoes";

export type StatusPedido = "rascunho" | "aguardando_aprovacao" | "devolvido" | "aprovado" | "enviado" | "recusado" | "cancelado";
export type StatusRecebimento = "pendente" | "parcial" | "recebido";

export const STATUS_PEDIDO: Record<StatusPedido, { nome: string; badge: string }> = {
  rascunho: { nome: "Rascunho", badge: "badge-muted" },
  aguardando_aprovacao: { nome: "Aguardando aprovação", badge: "badge-atencao" },
  devolvido: { nome: "Devolvido para ajustes", badge: "badge-alerta" },
  aprovado: { nome: "Aprovado, a enviar", badge: "badge-info" },
  enviado: { nome: "Enviado ao fornecedor", badge: "badge-ok" },
  recusado: { nome: "Recusado", badge: "badge-alerta" },
  cancelado: { nome: "Cancelado", badge: "badge-muted" },
};
export const RECEBIMENTO: Record<StatusRecebimento, { nome: string; badge: string }> = {
  pendente: { nome: "Não recebido", badge: "badge-muted" },
  parcial: { nome: "Recebido em parte", badge: "badge-atencao" },
  recebido: { nome: "Recebido", badge: "badge-ok" },
};
/** Status que ainda contam contra o saldo autorizado da requisição. */
export const ATIVOS: StatusPedido[] = ["rascunho", "aguardando_aprovacao", "devolvido", "aprovado", "enviado"];
/** Status de compromisso de compra firmado. */
export const COMPROMETIDOS: StatusPedido[] = ["aprovado", "enviado"];

export type AcaoPedido = "editar" | "enviar_aprovacao" | "aprovar" | "devolver" | "recusar" | "cancelar" | "marcar_envio";
export const TRANSICOES_PEDIDO: Record<AcaoPedido, StatusPedido[]> = {
  editar: ["rascunho", "devolvido"],
  enviar_aprovacao: ["rascunho", "devolvido"],
  aprovar: ["aguardando_aprovacao"],
  devolver: ["aguardando_aprovacao"],
  recusar: ["aguardando_aprovacao"],
  cancelar: ["rascunho", "aguardando_aprovacao", "devolvido", "aprovado", "enviado"],
  marcar_envio: ["aprovado", "enviado"],
};

// ---------------------------------------------------------------- dinheiro exato

/** Reais -> centavos inteiros. */
export const centavos = (v: number) => Math.round(Math.round(v * 1_000_000) / 10_000);
export const reais = (c: number) => c / 100;
/** Quantidade em milésimos e preço unitário em décimos de milésimo de real (até 4 casas). */
const qmil = (v: number) => BigInt(Math.round(v * 1000));
const vu4 = (v: number) => BigInt(Math.round(v * 10_000));

/** Divisão inteira com arredondamento meio para cima (valores não negativos). */
const divArred = (n: bigint, d: bigint) => (n * 2n + d) / (d * 2n);

/** quantidade x unitário, em centavos, sem erro de ponto flutuante. */
export const brutoItem = (quantidade: number, valorUnitario: number) => Number(divArred(qmil(quantidade) * vu4(valorUnitario), 100_000n));

/**
 * Distribui um valor em centavos proporcionalmente aos pesos (maiores restos): a soma das
 * partes é sempre exatamente o total. Pesos zerados recebem zero.
 */
export function distribuir(total: number, pesos: number[]): number[] {
  const soma = pesos.reduce((a, p) => a + p, 0);
  if (total === 0 || soma === 0) return pesos.map(() => 0);
  const T = BigInt(total), S = BigInt(soma);
  const base = pesos.map((p) => (T * BigInt(p)) / S);
  let resto = Number(T - base.reduce((a, b) => a + b, 0n));
  const ordem = pesos.map((p, i) => ({ i, r: (T * BigInt(p)) % S })).sort((a, b) => (a.r === b.r ? a.i - b.i : a.r > b.r ? -1 : 1));
  const out = base.map(Number);
  for (const o of ordem) { if (resto <= 0) break; if (pesos[o.i] > 0) { out[o.i] += 1; resto -= 1; } }
  return out;
}

export type RateioEntrada = { centro_custo_id: string; percentual: number };
export type ItemPedidoEntrada = { quantidade: number; valor_unitario: number; desconto: number; rateio: RateioEntrada[] };
export type ItemApurado = {
  bruto: number; desconto: number; liquido: number; frete: number; desconto_geral: number; total: number;
  rateio: { centro_custo_id: string; percentual: number; valor: number }[];
};
export type Apuracao = { itens: ItemApurado[]; subtotal: number; desconto_itens: number; desconto_geral: number; frete: number; total: number };

/**
 * Totais do pedido em centavos. Frete e desconto geral são distribuídos entre os itens pelo
 * valor líquido, e o total de cada item entre os centros de custo pelo percentual. Toda soma fecha.
 */
export function apurarPedido(itens: ItemPedidoEntrada[], freteReais: number, descontoGeralReais: number): { ok: true; a: Apuracao } | { ok: false; erro: string } {
  if (!itens.length) return { ok: false, erro: "Inclua ao menos um item." };
  const frete = centavos(freteReais), descGeral = centavos(descontoGeralReais);
  if (frete < 0 || descGeral < 0) return { ok: false, erro: "Frete e desconto não podem ser negativos." };
  const base: { bruto: number; desconto: number; liquido: number }[] = [];
  for (const [i, it] of itens.entries()) {
    const n = i + 1;
    if (!(Math.round(it.quantidade * 1000) > 0)) return { ok: false, erro: `Item ${n}: quantidade precisa ser maior que zero.` };
    if (it.valor_unitario < 0) return { ok: false, erro: `Item ${n}: valor unitário inválido.` };
    const bruto = brutoItem(it.quantidade, it.valor_unitario);
    const desconto = centavos(it.desconto || 0);
    if (desconto < 0 || desconto > bruto) return { ok: false, erro: `Item ${n}: o desconto não pode passar do valor do item.` };
    if (!it.rateio.length) return { ok: false, erro: `Item ${n}: escolha o centro de custo.` };
    const pct = it.rateio.map((r) => Math.round(r.percentual * 100));
    if (pct.some((p) => p <= 0)) return { ok: false, erro: `Item ${n}: percentual de rateio precisa ser maior que zero.` };
    if (pct.reduce((a, p) => a + p, 0) !== 10_000) return { ok: false, erro: `Item ${n}: o rateio precisa somar 100%.` };
    if (new Set(it.rateio.map((r) => r.centro_custo_id)).size !== it.rateio.length) return { ok: false, erro: `Item ${n}: centro de custo repetido no rateio.` };
    base.push({ bruto, desconto, liquido: bruto - desconto });
  }
  const somaLiquida = base.reduce((a, b) => a + b.liquido, 0);
  if (descGeral > somaLiquida) return { ok: false, erro: "O desconto geral não pode passar do valor dos itens." };
  const pesos = base.map((b) => b.liquido);
  // Sem valor líquido (tudo bonificado), o frete se divide igualmente.
  const fr = somaLiquida === 0 ? distribuir(frete, base.map(() => 1)) : distribuir(frete, pesos);
  const dg = distribuir(descGeral, pesos);
  const apurados: ItemApurado[] = base.map((b, i) => {
    const total = b.liquido + fr[i] - dg[i];
    const pct = itens[i].rateio.map((r) => Math.round(r.percentual * 100));
    const partes = distribuir(total, pct);
    return {
      ...b, frete: fr[i], desconto_geral: dg[i], total,
      rateio: itens[i].rateio.map((r, j) => ({ centro_custo_id: r.centro_custo_id, percentual: pct[j] / 100, valor: partes[j] })),
    };
  });
  const subtotal = base.reduce((a, b) => a + b.bruto, 0);
  const descItens = base.reduce((a, b) => a + b.desconto, 0);
  return { ok: true, a: { itens: apurados, subtotal, desconto_itens: descItens, desconto_geral: descGeral, frete, total: subtotal - descItens - descGeral + frete } };
}

// ---------------------------------------------------------------- regras do clube

export type ParametrosCompra = { cotacoes_minimas: number; cotacao_a_partir_de: number; pedido_direto_permitido: boolean; pedido_direto_limite: number | null };
export type CotacaoEntrada = { fornecedor_id: string; valor_total: number; escolhida: boolean };

/** Cotação exigida pelo valor do pedido? */
export const exigeCotacao = (p: ParametrosCompra, totalCentavos: number) =>
  p.cotacoes_minimas > 0 && totalCentavos >= centavos(p.cotacao_a_partir_de);

/**
 * Confere as cotações. Quando a regra exige, precisa do mínimo de fornecedores; havendo cotações
 * (exigidas ou não), uma é a escolhida, do mesmo fornecedor do pedido, e escolher uma proposta
 * que não é a de menor valor pede justificativa.
 */
export function conferirCotacoes(p: ParametrosCompra, totalCentavos: number, fornecedorId: string, cotacoes: CotacaoEntrada[], justificativa: string | null): string | null {
  const exige = exigeCotacao(p, totalCentavos);
  const forn = new Set(cotacoes.map((c) => c.fornecedor_id));
  if (forn.size !== cotacoes.length) return "Cada fornecedor entra uma vez só nas cotações.";
  if (exige && cotacoes.length < p.cotacoes_minimas)
    return `Pedidos a partir de ${brl(centavos(p.cotacao_a_partir_de))} precisam de ${p.cotacoes_minimas} cotações (há ${cotacoes.length}).`;
  if (!cotacoes.length) return null;
  const escolhidas = cotacoes.filter((c) => c.escolhida);
  if (escolhidas.length !== 1) return "Marque qual proposta foi escolhida.";
  if (escolhidas[0].fornecedor_id !== fornecedorId) return "A proposta escolhida precisa ser do fornecedor do pedido.";
  const menor = Math.min(...cotacoes.map((c) => centavos(c.valor_total)));
  const temJust = (justificativa ?? "").trim().length >= 10;
  if (centavos(escolhidas[0].valor_total) > menor && !temJust) return "A proposta escolhida não é a de menor valor: justifique a escolha (mínimo 10 caracteres).";
  if (exige && !temJust) return "Registre a justificativa da proposta escolhida (mínimo 10 caracteres).";
  return null;
}

/** Pedido direto (sem requisição) segue a regra do clube e sempre pede justificativa. */
export function conferirDireto(p: ParametrosCompra, totalCentavos: number, justificativa: string | null): string | null {
  if (!p.pedido_direto_permitido) return "A regra do clube não permite pedido sem requisição aprovada.";
  if (p.pedido_direto_limite !== null && totalCentavos > centavos(p.pedido_direto_limite))
    return `Pedido direto vai até ${brl(centavos(p.pedido_direto_limite))}. Acima disso, abra uma requisição.`;
  if ((justificativa ?? "").trim().length < 10) return "Pedido direto precisa de justificativa (mínimo 10 caracteres).";
  return null;
}

/**
 * Saldo autorizado: para cada item de requisição, o que já está em outros pedidos ativos mais
 * o deste pedido não pode passar da quantidade aprovada para compra.
 */
export function conferirSaldo(linhas: { rotulo: string; autorizado: number; em_outros: number; neste: number }[]): string | null {
  for (const l of linhas) {
    const saldo = Math.round(l.autorizado * 1000) - Math.round(l.em_outros * 1000);
    if (Math.round(l.neste * 1000) > saldo)
      return `${l.rotulo}: a requisição autoriza ${fq(l.autorizado)} e já há ${fq(l.em_outros)} em outros pedidos. Saldo para este pedido: ${fq(Math.max(0, saldo / 1000))}.`;
  }
  return null;
}

/** Situação de compra do item da requisição a partir dos pedidos. */
export function statusCompraItem(qtdCompra: number, emPedidosAtivos: number, comprometido: number): "pendente" | "em_cotacao" | "comprado" {
  const q = Math.round(qtdCompra * 1000);
  if (q > 0 && Math.round(comprometido * 1000) >= q) return "comprado";
  if (Math.round(emPedidosAtivos * 1000) > 0) return "em_cotacao";
  return "pendente";
}

// ---------------------------------------------------------------- quem pode

export type ContextoPedido = { status: StatusPedido; criado_por: string; total: number; centros: string[]; recebimento: StatusRecebimento };
type U = { id: string; perfil: string };

/**
 * Compras monta, envia para aprovação e marca o envio. Aprovar, devolver e recusar dependem da
 * alçada de pedido, e quem montou o pedido não aprova o próprio (sem autoaprovação).
 * Pedido já aprovado só é cancelado pela presidência ou pelo administrador, e só sem recebimento.
 */
export function podeExecutarPedido(acao: AcaoPedido, u: U, p: ContextoPedido, alcadas: Alcada[], compra: boolean): { ok: true } | { ok: false; motivo: string } {
  if (!TRANSICOES_PEDIDO[acao].includes(p.status)) return { ok: false, motivo: `Não é possível ${ROTULO_ACAO[acao]} um pedido ${STATUS_PEDIDO[p.status].nome.toLowerCase()}.` };
  if (acao === "editar" || acao === "enviar_aprovacao" || acao === "marcar_envio")
    return compra ? { ok: true } : { ok: false, motivo: "Só a equipe de Compras faz isso." };
  if (acao === "cancelar") {
    if (p.recebimento !== "pendente") return { ok: false, motivo: "Pedido com recebimento não é cancelado: registre a devolução no recebimento." };
    const alta = u.perfil === "admin" || u.perfil === "presidencia";
    if (p.status === "aprovado" || p.status === "enviado") return alta ? { ok: true } : { ok: false, motivo: "Pedido aprovado só é cancelado pela presidência ou pelo administrador." };
    return compra || alta ? { ok: true } : { ok: false, motivo: "Só Compras, a presidência ou o administrador cancelam." };
  }
  if (p.criado_por === u.id) return { ok: false, motivo: "Você não pode decidir um pedido que você montou." };
  if (!alcadaCobre(alcadas, u, reais(p.total), p.centros)) return { ok: false, motivo: "Você não tem alçada para o valor ou o centro de custo deste pedido." };
  return { ok: true };
}

export const ROTULO_ACAO: Record<AcaoPedido, string> = {
  editar: "alterar", enviar_aprovacao: "enviar para aprovação", aprovar: "aprovar", devolver: "devolver", recusar: "recusar", cancelar: "cancelar", marcar_envio: "marcar o envio de",
};

export function proximaAcaoPedido(status: StatusPedido, recebimento: StatusRecebimento) {
  switch (status) {
    case "rascunho": return "Compras (enviar para aprovação)";
    case "devolvido": return "Compras (ajustar)";
    case "aguardando_aprovacao": return "Aprovador";
    case "aprovado": return "Compras (enviar ao fornecedor)";
    case "enviado": return recebimento === "recebido" ? "-" : "Almoxarifado (receber)";
    default: return "-";
  }
}

const brl = (c: number) => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const fq = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 3 });
