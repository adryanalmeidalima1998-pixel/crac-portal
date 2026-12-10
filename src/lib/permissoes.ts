/**
 * Permissões do portal, como num ERP: perfil x módulo (área) e perfil x recurso x ação.
 * Arquivo puro (sem servidor) para servir ao menu, às telas e aos testes. A validação
 * de verdade acontece no servidor, que chama estas mesmas funções.
 */
export type Perfil = "admin" | "presidencia" | "financeiro" | "executivo" | "saude" | "comissao" | "administrativo" | "compras" | "almoxarifado";

/** Áreas (módulos). "dm" é Saúde e performance; "usuarios" é Configurações. */
export type Area =
  | "financeiro" | "compras" | "estoque" | "juridico" | "comercial" | "patrimonio"
  | "elenco" | "dm" | "scouting" | "rh" | "usuarios";
export type Nivel = "ler" | "editar";

const TODAS_EDITAR: Partial<Record<Area, Nivel>> = {
  financeiro: "editar", compras: "editar", estoque: "editar", juridico: "editar", comercial: "editar", patrimonio: "editar",
  elenco: "editar", dm: "editar", scouting: "editar", rh: "editar",
};

const ACESSO: Record<Perfil, Partial<Record<Area, Nivel>>> = {
  admin: { ...TODAS_EDITAR, usuarios: "editar" },
  presidencia: { ...TODAS_EDITAR },
  // "compras: ler" dá acesso às requisições (abrir e acompanhar as próprias); o que cada um faz lá dentro
  // é decidido pelas ações abaixo e pelas alçadas de aprovação.
  financeiro: { financeiro: "editar", compras: "ler" },
  executivo: { dm: "ler", elenco: "editar", scouting: "editar", compras: "ler" },
  saude: { dm: "editar", compras: "ler" },
  comissao: { dm: "ler", elenco: "ler", compras: "ler" },
  administrativo: {},
  compras: { compras: "editar", estoque: "ler" },
  almoxarifado: { estoque: "editar", compras: "ler" },
};

export const acessoArea = (perfil: Perfil, area: Area): Nivel | null => ACESSO[perfil]?.[area] ?? null;
export const podeArea = (perfil: Perfil, area: Area, nivel: Nivel = "ler") => {
  const a = acessoArea(perfil, area);
  return a === "editar" || (a === "ler" && nivel === "ler");
};

/** Recursos com controle por ação. */
export type Recurso = "fin.titulos" | "cad.parceiros" | "cad.entidades" | "cad.centros" | "cad.naturezas" | "cmp.requisicoes" | "cmp.pedidos" | "est.estoque";
export type Acao =
  | "ver" | "incluir" | "alterar" | "baixar" | "estornar" | "cancelar"
  | "solicitar" | "ver_todas" | "comprar" | "movimentar" | "entregar" | "cadastrar";

const ACOES: Record<Recurso, Partial<Record<Perfil, Acao[]>>> = {
  "fin.titulos": {
    admin: ["ver", "incluir", "alterar", "baixar", "estornar", "cancelar"],
    presidencia: ["ver", "incluir", "alterar", "baixar", "estornar", "cancelar"],
    // O financeiro opera o dia a dia; estorno de baixa fica com presidência e administrador.
    financeiro: ["ver", "incluir", "alterar", "baixar", "cancelar"],
  },
  "cad.parceiros": {
    admin: ["ver", "incluir", "alterar"],
    presidencia: ["ver", "incluir", "alterar"],
    financeiro: ["ver", "incluir", "alterar"],
    compras: ["ver", "incluir", "alterar"],
  },
  "cad.entidades": { admin: ["ver", "incluir", "alterar"], presidencia: ["ver"] },
  "cad.centros": { admin: ["ver", "incluir", "alterar"], presidencia: ["ver", "incluir", "alterar"], financeiro: ["ver"] },
  "cad.naturezas": { admin: ["ver", "incluir", "alterar"], presidencia: ["ver", "incluir", "alterar"], financeiro: ["ver"] },
  // Aprovar requisição não é ação de perfil: depende da alçada (Configurações > Alçadas de compras).
  "cmp.requisicoes": {
    admin: ["solicitar", "ver_todas", "comprar"],
    presidencia: ["solicitar", "ver_todas", "comprar"],
    compras: ["solicitar", "ver_todas", "comprar"],
    almoxarifado: ["solicitar", "ver_todas"],
    financeiro: ["solicitar"],
    executivo: ["solicitar"],
    saude: ["solicitar"],
    comissao: ["solicitar"],
  },
  // Pedido de compra: Compras monta e envia; aprovar depende da alçada de pedido. O financeiro acompanha
  // os pedidos porque eles são compromissos de compra (o título a pagar nasce no recebimento).
  "cmp.pedidos": {
    admin: ["ver_todas", "incluir", "cancelar"],
    presidencia: ["ver_todas", "incluir", "cancelar"],
    compras: ["ver_todas", "incluir", "cancelar"],
    financeiro: ["ver_todas"],
  },
  "est.estoque": {
    admin: ["ver", "movimentar", "entregar", "cadastrar"],
    presidencia: ["ver", "movimentar", "entregar", "cadastrar"],
    almoxarifado: ["ver", "movimentar", "entregar", "cadastrar"],
    compras: ["ver"],
  },
};

export const permite = (perfil: Perfil, recurso: Recurso, acao: Acao) => ACOES[recurso]?.[perfil]?.includes(acao) ?? false;

/** Administrador enxerga todas as entidades; os demais, só as vinculadas ao usuário. */
export const veTodasEntidades = (perfil: Perfil) => perfil === "admin";
