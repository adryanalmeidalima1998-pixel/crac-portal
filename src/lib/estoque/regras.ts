/**
 * Regras puras de estoque e recebimento: quantidades em milésimos, lote e validade, quem pode
 * ser estornado, saldo do pedido por item e identidade do documento fiscal. Sem banco.
 */
export type TipoMov = "entrada" | "saida" | "ajuste_entrada" | "ajuste_saida";
export type OrigemMov = "saldo_inicial" | "inventario" | "entrega_requisicao" | "recebimento_compra" | "avulso" | "doacao" | "devolucao" | "baixa" | "estorno" | "transferencia" | "kit" | "loja";

export const mil = (v: number) => Math.round(v * 1000);
export const demil = (v: number) => v / 1000;
export const entra = (t: TipoMov) => t === "entrada" || t === "ajuste_entrada";

export const TIPO_MOV: Record<TipoMov, string> = { entrada: "Entrada", saida: "Saída", ajuste_entrada: "Ajuste (+)", ajuste_saida: "Ajuste (-)" };
export const ORIGEM_MOV: Record<OrigemMov, string> = {
  saldo_inicial: "Saldo inicial", inventario: "Inventário", entrega_requisicao: "Entrega de requisição", recebimento_compra: "Recebimento de compra",
  avulso: "Avulso", doacao: "Doação", devolucao: "Devolução", baixa: "Baixa", estorno: "Estorno", transferencia: "Transferência entre locais", kit: "Kit do atleta", loja: "Pedido da loja",
};
export const MOTIVOS_BAIXA = {
  consumo: "Consumo do setor", entrega_interna: "Entrega interna", dispensacao: "Dispensação (atleta/paciente)", perda: "Perda ou extravio",
  vencimento: "Vencimento", avaria: "Avaria", ajuste: "Ajuste de inventário", outro: "Outro",
} as const;
/** Motivos que só aparecem em movimentos gerados (kits): não entram no formulário de baixa. */
export const MOTIVOS_EXTRA: Record<string, string> = { emprestimo: "Empréstimo ao atleta" };
export type MotivoBaixa = keyof typeof MOTIVOS_BAIXA;
export const DESTINOS = { setor: "Setor (centro de custo)", requisicao: "Requisição", dispensacao: "Dispensação", outro: "Outro" } as const;
export type Destino = keyof typeof DESTINOS;
/** Origens de entrada avulsa: não geram obrigação financeira, só movimentam estoque. */
export const ORIGENS_AVULSAS = { doacao: "Doação", devolucao: "Devolução (de setor ou atleta)", inventario: "Ajuste de inventário", saldo_inicial: "Saldo inicial" } as const;

/** Lote e validade conforme o cadastro do item. Não aceita entrada já vencida. */
export function conferirLoteValidade(item: { controla_lote: boolean; controla_validade: boolean }, lote: string | null, validade: string | null, hoje: string, entrada: boolean) {
  if (item.controla_lote && !lote?.trim()) return "Este item exige lote.";
  if (item.controla_validade && !validade) return "Este item exige validade.";
  if (validade && !/^\d{4}-\d{2}-\d{2}$/.test(validade)) return "Validade inválida.";
  if (entrada && validade && validade < hoje) return "Validade já vencida: não dá entrada em item vencido.";
  return null;
}

/** Baixa só do disponível (físico menos reservado para requisições). */
export function conferirDisponivel(quantidade: number, disponivel: number, unidade = "") {
  if (!(mil(quantidade) > 0)) return "Quantidade precisa ser maior que zero.";
  if (mil(quantidade) > mil(disponivel)) return `Saldo disponível insuficiente: há ${fq(Math.max(0, disponivel))}${unidade ? " " + unidade : ""} disponível.`;
  return null;
}

/** Destino coerente com o que foi informado. */
export function conferirDestino(d: { destino_tipo: Destino; centro_custo_id: string | null; requisicao_id: string | null; descricao: string | null }) {
  if (d.destino_tipo === "setor" && !d.centro_custo_id) return "Escolha o setor (centro de custo) que recebeu.";
  if (d.destino_tipo === "requisicao" && !d.requisicao_id) return "Informe a requisição.";
  if ((d.destino_tipo === "dispensacao" || d.destino_tipo === "outro") && (d.descricao ?? "").trim().length < 2) return "Informe para quem foi (atleta, paciente ou destino).";
  return null;
}

/** Movimento oposto do estorno. */
export const tipoEstorno = (t: TipoMov): TipoMov => (entra(t) ? "ajuste_saida" : "ajuste_entrada");

/** Quais movimentos se estornam aqui. Os de recebimento voltam pelo recebimento (mexem no pedido e no financeiro). */
export function podeEstornarMovimento(m: { origem_tipo: OrigemMov; estorno_de: string | null; estornado: boolean }): string | null {
  if (m.estorno_de) return "Um estorno não é estornado. Faça um novo movimento.";
  if (m.estornado) return "Este movimento já foi estornado.";
  if (m.origem_tipo === "recebimento_compra") return "Movimento de recebimento: estorne pelo recebimento no pedido de compra.";
  if (m.origem_tipo === "transferencia") return "Transferência: faça a transferência de volta (destino para origem), que movimenta os dois locais juntos.";
  if (m.origem_tipo === "loja") return "Cancele o pedido na loja.";
  if (m.origem_tipo === "kit") return "Entrega de kit: registre a devolução pelo histórico de kits do atleta.";
  if (m.origem_tipo === "inventario") return "Ajuste de inventário: abra um novo inventário para corrigir.";
  if (m.origem_tipo === "entrega_requisicao") return "Entrega de requisição: registre uma devolução (entrada avulsa) para voltar o item ao estoque.";
  return null;
}

// ---------------------------------------------------------------- recebimento

export type StatusRecebimento = "pendente" | "parcial" | "recebido";

/** Saldo a receber por item do pedido. */
export const saldoAReceber = (pedida: number, recebida: number) => demil(Math.max(0, mil(pedida) - mil(recebida)));

/** Recebimento não passa do que falta receber em cada item. */
export function conferirRecebimento(linhas: { rotulo: string; pedida: number; recebida: number; agora: number }[]) {
  const validas = linhas.filter((l) => mil(l.agora) > 0);
  if (!validas.length) return "Informe a quantidade recebida de ao menos um item.";
  for (const l of linhas) {
    if (mil(l.agora) < 0) return `${l.rotulo}: quantidade inválida.`;
    const saldo = mil(l.pedida) - mil(l.recebida);
    if (mil(l.agora) > saldo) return `${l.rotulo}: o pedido tem ${fq(l.pedida)}, já foram recebidos ${fq(l.recebida)}. Falta receber ${fq(Math.max(0, saldo) / 1000)}.`;
  }
  return null;
}

export function statusRecebimento(itens: { pedida: number; recebida: number }[]): StatusRecebimento {
  if (itens.length && itens.every((i) => mil(i.recebida) >= mil(i.pedida))) return "recebido";
  if (itens.some((i) => mil(i.recebida) > 0)) return "parcial";
  return "pendente";
}

/** Quantidade que entra no estoque (unidade do pedido x fator de conversão). */
export const qtdEstoque = (quantidade: number, fator: number) => demil(Math.round(mil(quantidade) * fator));

/** Identidade do documento fiscal: número e série sem zeros à esquerda e em maiúsculas (NF 000123 = NF 123). */
export function normalizarDocumento(numero: string, serie: string | null) {
  const n = numero.trim().toUpperCase().replace(/\s+/g, "");
  const s = (serie ?? "").trim().toUpperCase().replace(/\s+/g, "");
  return { numero: /^\d+$/.test(n) ? String(BigInt(n)) : n, serie: /^\d+$/.test(s) ? String(Number(s)) : s };
}

export const TIPOS_DOCUMENTO = { nfe: "NF-e", nfse: "NFS-e (serviço)", nfce: "NFC-e", rpa:"RPA", recibo: "Recibo", fatura: "Fatura", outro: "Outro" } as const;
export type TipoDocumento = keyof typeof TIPOS_DOCUMENTO;
export const rotuloDocumento = (d: { tipo: TipoDocumento; numero: string; serie: string }) => `${TIPOS_DOCUMENTO[d.tipo]} ${d.numero}${d.serie ? ` série ${d.serie}` : ""}`;

const fq = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 3 });
