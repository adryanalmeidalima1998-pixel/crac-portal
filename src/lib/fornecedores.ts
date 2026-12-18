import { normalizarDocumento, cnpjValido } from "./documentos-fiscais";
import { z } from "zod";
export const itens = {
  habilitacao: "Habilitação vigente",
  banco: "Titularidade bancária",
  receita: "Situação cadastral",
  federal: "Certidão federal",
  estadual: "Certidão estadual",
  municipal: "Certidão municipal",
  fgts: "FGTS",
  trabalhista: "Trabalhista",
  declaracao: "Declaração de regularidade",
  integridade: "Integridade e conflito de interesses",
  sancoes: "Sanções · CEIS/CNEP",
  societario: "Quadro societário",
};
export const resultados = {
  ativo: "Cadastro ativo",
  regular: "Regular",
  cpend: "Positiva com efeitos de negativa",
  faltante: "Documento faltante",
  vencido: "Vencido",
  incerto: "Incerteza",
  falha: "Consulta indisponível",
  revisao: "Exige revisão humana",
  impedimento: "Restrição aplicável confirmada",
  sem_efeito: "Sem impedimento no escopo analisado",
};
export const estados = {
  recebido: "Recebido",
  analise: "Em análise",
  pendencia: "Pendência",
  habilitado: "Habilitado",
  suspenso: "Suspenso",
  inativo: "Inativo",
  expirado: "Expirado",
};
export const etapas = {
  cotacao: "Cotação",
  escolha: "Escolha",
  autorizacao: "Autorização",
  pagamento: "Pagamento",
};
export const contratos = {
  todos: "Todos",
  material: "Material",
  servico: "Serviço",
  direto: "Título sem pedido",
};
export type Item = keyof typeof itens;
export type Etapa = keyof typeof etapas;
export const aviso = "CRAC · Fornecedores v1";
export function documentoValido(valor: string, pf: boolean) {
  const s = normalizarDocumento(valor);
  if (cnpjValido(s)) return true;
  if (!pf || !/^\d{11}$/.test(s) || /^(\d)\1{10}$/.test(s)) return false;
  return [9, 10].every(
    (n) =>
      (([...s.slice(0, n)].reduce((a, d, i) => a + Number(d) * (n + 1 - i), 0) *
        10) %
        11) %
        10 ===
      Number(s[n]),
  );
}
const campo = z.string().trim().min(2).max(600);
export const inscricao = z.object({
  nome: campo.max(160),
  fantasia: z.string().trim().max(160),
  documento: campo.max(30).transform(normalizarDocumento),
  representante: campo,
  endereco: campo,
  cidade: campo.max(80),
  telefone: campo
    .max(40)
    .regex(/^[+ ()0-9.-]+$/)
    .refine((x) => x.replace(/\D/g, "").length >= 10),
  email: z.string().trim().email().max(160).toLowerCase(),
  whatsapp: z.literal("on").optional(),
  categorias: campo,
  cobertura: campo,
  referencias: z.string().trim().max(600),
  capacidade: campo,
  condicoes: campo,
  aceite: z.literal("on"),
});
export function aceito(item: Item, res: string) {
  if (item === "receita") return res === "ativo";
  if (item === "sancoes") return res === "sem_efeito";
  if (res === "cpend")
    return ["federal", "municipal", "estadual", "trabalhista"].includes(item);
  return res === "regular";
}
