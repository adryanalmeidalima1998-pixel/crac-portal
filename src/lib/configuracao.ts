/** Configurações: dados puros (sem banco) usados pela auditoria e pela tela de perfis e permissões. */
import { matrizAcesso, matrizAcoes, type Acao, type Area, type Perfil, type Recurso } from "./permissoes";

/** Módulo de cada ação da auditoria (prefixo antes do ponto). */
export const MODULO_DA_ACAO: Record<string, string[]> = {
  Financeiro: ["titulo.", "lancamento.", "conciliacao.", "orcamento.", "folha.", "importacao.", "relatorio."],
  Compras: ["requisicao.", "pedido.", "compras.", "alcada."],
  Estoque: ["estoque."],
  Jurídico: ["contrato."],
  Comercial: ["comercial.", "comunicacao.", "venda.", "socio.", "bilheteria.", "loja."],
  RH: ["rh."],
  Patrimônio: ["patrimonio."],
  Futebol: ["futebol."],
  Saúde: ["saude.", "fisiologia.", "nutricao."],
  Scouting: ["scouting.", "cig."],
  Cadastros: ["parceiro.", "entidade.", "centro.", "natureza."],
  Acesso: ["login", "senha.", "usuario.", "config.", "configuracao."],
};
export const moduloDe = (acao: string) => Object.entries(MODULO_DA_ACAO).find(([, ps]) => ps.some((p) => acao.startsWith(p)))?.[0] ?? "Outros";

export const NOMES_AREA: Record<Area, string> = {
  financeiro: "Financeiro", compras: "Compras", estoque: "Estoque", juridico: "Jurídico", comercial: "Comercial", patrimonio: "Patrimônio", elenco: "Futebol",
  dm: "Departamento médico", fisiologia: "Fisiologia", nutricao: "Nutrição", scouting: "Scouting", rh: "RH", usuarios: "Configurações",
};
export const NOMES_RECURSO: Record<Recurso, string> = {
  "fin.titulos": "Títulos (contas a pagar e receber)", "fin.gerencial": "Financeiro gerencial", "cad.parceiros": "Parceiros", "cad.entidades": "Entidades",
  "cad.centros": "Centros de custo", "cad.naturezas": "Naturezas financeiras", "cmp.requisicoes": "Requisições de compra", "cmp.pedidos": "Pedidos de compra",
  "est.estoque": "Estoque", "jur.contratos": "Contratos", "com.crm": "Comercial (CRM)", "pat.patrimonio": "Patrimônio", "nut.nutricao": "Nutrição",
  "rh.operacao": "RH e alojamento", "com.pautas": "Comunicação", "com.vendas": "Vendas e sócios",
  "fut.futebol": "Futebol", "sau.saude": "Saúde e fisiologia", "cfg.config": "Configurações",
};

/** Matriz para a tela: nível por área e ações por recurso, para cada perfil. */
export function matrizPermissoes(perfis: Perfil[]) {
  const acesso = matrizAcesso();
  const acoes = matrizAcoes();
  const areas = Object.keys(NOMES_AREA) as Area[];
  return {
    areas: areas.map((a) => ({ area: a, nome: NOMES_AREA[a], porPerfil: Object.fromEntries(perfis.map((p) => [p, acesso[p]?.[a] ?? null])) })),
    recursos: (Object.keys(acoes) as Recurso[]).map((r) => {
      const todas = [...new Set(Object.values(acoes[r]).flat())] as Acao[];
      return { recurso: r, nome: NOMES_RECURSO[r] ?? r, acoes: todas, porPerfil: Object.fromEntries(perfis.map((p) => [p, acoes[r][p] ?? []])) };
    }),
  };
}
