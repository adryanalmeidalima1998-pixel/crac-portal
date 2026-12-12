import type { Perfil } from "./permissoes";
export const podeCentral = (perfil: Perfil) => perfil === "presidencia" || perfil === "admin";
export const TIPOS_DECISAO = { requisicao: "Requisições", pedido: "Pedidos de compra", contrato: "Contratos", inventario: "Inventários", configuracao: "Configurações" } as const;
export type TipoDecisao = keyof typeof TIPOS_DECISAO;
export const ACOES_DECISAO = {
  requisicao: ["aprovar", "devolver", "recusar"], pedido: ["aprovar", "devolver", "recusar"],
  contrato: ["aprovar", "devolver"], inventario: ["autorizar", "recontar", "cancelar"], configuracao: ["resolver"],
} as const;
export const ROTULOS_DECISAO: Record<string,string> = { aprovar: "Aprovar", devolver: "Devolver para ajustes", recusar: "Recusar", autorizar: "Autorizar ajuste", recontar: "Solicitar recontagem", cancelar: "Cancelar inventário", resolver: "Registrar decisão" };
export function validaDecisao(tipo: string, acao: string, motivo: string) {
  if (!Object.hasOwn(ACOES_DECISAO,tipo) || !(ACOES_DECISAO[tipo as TipoDecisao] as readonly string[]).includes(acao)) return "Decisão inválida para este documento.";
  if (motivo.length > (tipo === "inventario" ? 500 : 1000)) return "Observação muito longa.";
  if (!["aprovar","autorizar"].includes(acao) && motivo.trim().length < 5) return "Explique a decisão (mínimo de 5 caracteres).";
  return null;
}
