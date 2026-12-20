/**
 * Regras puras da requisição de compra: status e transições, divisão entre estoque e compra,
 * valor que passa pela alçada e quem pode aprovar. Sem banco, para servidor, telas e testes.
 */
export type StatusRequisicao = "rascunho" | "aguardando_aprovacao" | "devolvida" | "aprovada" | "recusada" | "cancelada" | "concluida";
export type Prioridade = "baixa" | "normal" | "alta" | "urgente";

export const STATUS: Record<StatusRequisicao, { nome: string; badge: string }> = {
  rascunho: { nome: "Rascunho", badge: "badge-muted" },
  aguardando_aprovacao: { nome: "Aguardando aprovação", badge: "badge-atencao" },
  devolvida: { nome: "Devolvida para ajustes", badge: "badge-alerta" },
  aprovada: { nome: "Aprovada", badge: "badge-info" },
  recusada: { nome: "Recusada", badge: "badge-alerta" },
  cancelada: { nome: "Cancelada", badge: "badge-muted" },
  concluida: { nome: "Concluída", badge: "badge-ok" },
};
export const PRIORIDADES: Record<Prioridade, string> = { baixa: "Baixa", normal: "Normal", alta: "Alta", urgente: "Urgente" };

export type AcaoRequisicao = "editar" | "enviar" | "aprovar" | "devolver" | "recusar" | "cancelar";

/** Transições do fluxo. Quem pode disparar cada uma é decidido em podeExecutar. */
export const TRANSICOES: Record<AcaoRequisicao, { de: StatusRequisicao[]; para: StatusRequisicao | null }> = {
  editar: { de: ["rascunho", "devolvida"], para: null },
  enviar: { de: ["rascunho", "devolvida"], para: "aguardando_aprovacao" },
  aprovar: { de: ["aguardando_aprovacao"], para: "aprovada" },
  devolver: { de: ["aguardando_aprovacao"], para: "devolvida" },
  recusar: { de: ["aguardando_aprovacao"], para: "recusada" },
  cancelar: { de: ["rascunho", "aguardando_aprovacao", "devolvida"], para: "cancelada" },
};

/** Quantidades em milésimos inteiros para não errar em 0,1 + 0,2. */
export const mil = (v: number) => Math.round(v * 1000);
export const demil = (v: number) => v / 1000;

/**
 * Divide a quantidade entre almoxarifado e compra. Com "atender pelo estoque", usa o saldo
 * disponível até a quantidade pedida e compra só o que falta; sem isso, compra tudo.
 */
export function dividirAtendimento(quantidade: number, disponivel: number, usarEstoque: boolean) {
  const q = mil(quantidade);
  if (q <= 0) throw new Error("Quantidade precisa ser maior que zero.");
  const e = usarEstoque ? Math.max(0, Math.min(q, mil(disponivel))) : 0;
  return { qtd_estoque: demil(e), qtd_compra: demil(q - e) };
}

/** Valor estimado só da parte a comprar (é o que passa pela alçada). */
export function valorCompra(itens: { qtd_compra: number; valor_unitario_estimado: number | null }[]) {
  const c = itens.reduce((a, i) => a + Math.round(mil(i.qtd_compra) * Math.round((i.valor_unitario_estimado ?? 0) * 100) / 1000), 0);
  return c / 100;
}

/** Confere os itens antes do envio. */
export function validarItens(itens: { descricao: string; quantidade: number; qtd_compra: number; valor_unitario_estimado: number | null; centro_custo_id: string | null }[]) {
  if (!itens.length) return "Inclua ao menos um item.";
  for (const [i, it] of itens.entries()) {
    const n = i + 1;
    if (!it.descricao || it.descricao.trim().length < 2) return `Item ${n}: descreva o item.`;
    if (!(mil(it.quantidade) > 0)) return `Item ${n}: quantidade precisa ser maior que zero.`;
    if (!it.centro_custo_id) return `Item ${n}: escolha o centro de custo.`;
    if (mil(it.qtd_compra) > 0 && !(Math.round((it.valor_unitario_estimado ?? 0) * 100) > 0))
      return `Item ${n}: informe o valor unitário estimado da parte a comprar.`;
  }
  return null;
}

export type Alcada = { perfil: string | null; usuario_id: string | null; valor_maximo: number | null; centro_custo_id: string | null; ativo: boolean };

/** Alçadas que valem para o usuário (por perfil ou nominais). */
export const alcadasDo = (alcadas: Alcada[], u: { id: string; perfil: string }) =>
  ["executivo","fisioterapia","vice","tesouraria","auxiliar","supervisor","pagamentos"].includes(u.perfil)?[]:alcadas.filter((a) => a.ativo && (a.usuario_id === u.id || (a.perfil !== null && a.perfil === u.perfil)));

/**
 * Uma alçada cobre a requisição se o teto for maior ou igual ao valor a comprar e se o centro
 * de custo dela for vazio (todos) ou o mesmo de todos os itens.
 */
export function alcadaCobre(alcadas: Alcada[], u: { id: string; perfil: string }, valor: number, centros: string[]) {
  const unicos = [...new Set(centros)];
  return alcadasDo(alcadas, u).some(
    (a) => (a.valor_maximo === null || Math.round(a.valor_maximo * 100) >= Math.round(valor * 100)) &&
      (a.centro_custo_id === null || unicos.every((c) => c === a.centro_custo_id)),
  );
}

export type ContextoReq = { status: StatusRequisicao; solicitante_id: string; valor: number; centros: string[] };

/** Quem pode o quê. Aprovador nunca aprova a própria requisição (fluxo padrão sem autoaprovação). */
export function podeExecutar(
  acao: AcaoRequisicao, u: { id: string; perfil: string }, r: ContextoReq, alcadas: Alcada[],
): { ok: true } | { ok: false; motivo: string } {
  if (!TRANSICOES[acao].de.includes(r.status)) return { ok: false, motivo: `Não é possível ${acao} uma requisição ${STATUS[r.status].nome.toLowerCase()}.` };
  const dono = r.solicitante_id === u.id;
  if (acao === "editar" || acao === "enviar") return dono ? { ok: true } : { ok: false, motivo: "Só o solicitante altera ou envia a requisição." };
  if (acao === "cancelar") {
    if (dono || u.perfil === "admin" || u.perfil === "presidencia") return { ok: true };
    return { ok: false, motivo: "Só o solicitante, a presidência ou o administrador cancelam." };
  }
  // aprovar, devolver, recusar: decisão do aprovador
  if (dono) return { ok: false, motivo: "Você não pode decidir a própria requisição." };
  if (!alcadaCobre(alcadas, u, r.valor, r.centros)) return { ok: false, motivo: "Você não tem alçada para o valor ou o centro de custo desta requisição." };
  return { ok: true };
}

/** Quem age em seguida, para a coluna "próxima ação". */
export function proximaAcao(r: { status: StatusRequisicao; compra_pendente: boolean; entrega_pendente: boolean }) {
  switch (r.status) {
    case "rascunho": return "Solicitante (enviar)";
    case "devolvida": return "Solicitante (ajustar)";
    case "aguardando_aprovacao": return "Aprovador";
    case "aprovada":
      if (r.entrega_pendente && r.compra_pendente) return "Almoxarifado e Compras";
      if (r.entrega_pendente) return "Almoxarifado (entregar)";
      if (r.compra_pendente) return "Compras (comprar)";
      return "-";
    default: return "-";
  }
}
