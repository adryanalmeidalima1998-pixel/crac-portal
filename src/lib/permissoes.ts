/**
 * Permissões do portal, como num ERP: perfil x módulo (área) e perfil x recurso x ação.
 * Arquivo puro (sem servidor) para servir ao menu, às telas e aos testes. A validação
 * de verdade acontece no servidor, que chama estas mesmas funções.
 */
export type Perfil = "admin" | "presidencia" | "financeiro" | "executivo" | "saude" | "comissao" | "administrativo" | "compras" | "almoxarifado" | "juridico" | "comercial" | "nutricao" | "cozinha" | "fisiologia";

/**
 * Áreas (módulos). "dm" é o departamento médico (Saúde e admin editam; Executivo consulta); "fisiologia" é
 * GPS, bem-estar, maturação e a disponibilidade esportiva; "usuarios" é Configurações.
 */
export type Area =
  | "financeiro" | "compras" | "estoque" | "juridico" | "comercial" | "patrimonio"
  | "elenco" | "dm" | "fisiologia" | "nutricao" | "scouting" | "rh" | "usuarios";
export type Nivel = "ler" | "editar";

const TODAS_EDITAR: Partial<Record<Area, Nivel>> = {
  financeiro: "editar", compras: "editar", estoque: "editar", juridico: "editar", comercial: "editar", patrimonio: "editar",
  elenco: "editar", dm: "editar", fisiologia: "editar", nutricao: "editar", scouting: "editar", rh: "editar",
};
// A edição do prontuário é reservada à Saúde e ao administrador.
const { dm: _clinico, ...SEM_CLINICO } = TODAS_EDITAR; // eslint-disable-line @typescript-eslint/no-unused-vars

const ACESSO: Record<Perfil, Partial<Record<Area, Nivel>>> = {
  admin: { ...TODAS_EDITAR, usuarios: "editar" },
  presidencia: { ...SEM_CLINICO, dm: "ler", fisiologia: "ler" },
  // "compras: ler" dá acesso às requisições (abrir e acompanhar as próprias); o que cada um faz lá dentro
  // é decidido pelas ações abaixo e pelas alçadas de aprovação.
  financeiro: { financeiro: "editar", compras: "ler", juridico: "ler", comercial: "ler", patrimonio: "ler" },
  // Executivo consulta o módulo médico, além da disponibilidade e carga; a comissão consulta a situação esportiva.
  executivo: { dm: "ler", fisiologia: "ler", elenco: "editar", scouting: "editar", compras: "ler", juridico: "ler" },
  saude: { dm: "editar", fisiologia: "editar", nutricao: "editar" },
  comissao: { fisiologia: "ler", elenco: "ler", compras: "ler" },
  // Fisiologista / preparação física: importa GPS, registra bem-estar e maturação. Não vê o prontuário.
  fisiologia: { fisiologia: "editar", compras: "ler" },
  // Administrativo cuida da CRAC Propriedades: imóveis, bens, manutenção e minutas de locação.
  administrativo: { patrimonio: "editar", juridico: "ler", compras: "ler", rh: "editar" },
  compras: { compras: "editar", estoque: "ler" },
  almoxarifado: { estoque: "editar", compras: "ler" },
  juridico: { juridico: "editar", comercial: "ler", patrimonio: "ler" },
  comercial: { comercial: "editar", juridico: "ler" },
  // Etapa 8: nutricionista (cardápios, acompanhamento individual, suplementação) e Cozinha/Refeitório
  // (operação: cardápios publicados, abastecimento, produção). A cozinha não vê dados individuais.
  nutricao: { nutricao: "editar", compras: "ler" },
  cozinha: { nutricao: "editar", compras: "ler" },
};

export const acessoArea = (perfil: Perfil, area: Area): Nivel | null => ACESSO[perfil]?.[area] ?? null;
export const podeArea = (perfil: Perfil, area: Area, nivel: Nivel = "ler") => {
  const a = acessoArea(perfil, area);
  return a === "editar" || (a === "ler" && nivel === "ler");
};

/** Recursos com controle por ação. */
export type Recurso = "fin.titulos" | "cad.parceiros" | "cad.entidades" | "cad.centros" | "cad.naturezas" | "cmp.requisicoes" | "cmp.pedidos" | "est.estoque" | "jur.contratos" | "com.crm" | "pat.patrimonio" | "nut.nutricao" | "fut.futebol" | "sau.saude" | "fin.gerencial" | "cfg.config";
export type Acao =
  | "ver" | "incluir" | "alterar" | "baixar" | "estornar" | "cancelar"
  | "solicitar" | "ver_todas" | "comprar" | "movimentar" | "entregar" | "cadastrar" | "receber" | "ativar" | "importar" | "manutencao" | "configurar" | "cardapio" | "producao" | "individual" | "dispensar" | "programar"
  | "clinico" | "disponibilidade" | "tratamentos" | "fisiologia" | "bem_estar_ver" | "bem_estar" | "maturacao" | "materiais"
  | "orcar" | "conciliar" | "inventariar" | "autorizar"
  | "montagem" | "ver_montagem"
  | "usuarios" | "entidades" | "centros" | "naturezas" | "alcadas" | "numeracao" | "temporadas" | "auditoria" | "permissoes" | "pendencias";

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
    comissao: ["solicitar"],
    administrativo: ["solicitar"],
    nutricao: ["solicitar"],
    cozinha: ["solicitar"],
  },
  // Pedido de compra: Compras monta e envia; aprovar depende da alçada de pedido. O financeiro acompanha
  // os pedidos porque eles são compromissos de compra (o título a pagar nasce no recebimento).
  // "receber" aqui é o aceite de serviço (sem entrada física); "estornar" desfaz um recebimento (mexe no
  // pedido e no título do documento fiscal), por isso fica com presidência e administrador.
  "cmp.pedidos": {
    admin: ["ver_todas", "incluir", "cancelar", "receber", "estornar"],
    presidencia: ["ver_todas", "incluir", "cancelar", "receber", "estornar"],
    compras: ["ver_todas", "incluir", "cancelar", "receber"],
    financeiro: ["ver_todas"],
  },
  // Contratos: quem elabora depende do tipo (elaboraTipo); revisar é do jurídico, aprovar da presidência
  // (regras em lib/juridico/contratos); "ativar" é a ativação financeira manual ou o reprocessamento.
  "jur.contratos": {
    admin: ["ver_todas", "ativar"],
    presidencia: ["ver_todas", "ativar"],
    juridico: ["ver_todas"],
    financeiro: ["ver_todas", "ativar"],
  },
  // CRM comercial: o comercial opera; financeiro e jurídico consultam (painel, contratos, contrapartidas).
  "com.crm": {
    admin: ["ver", "incluir", "alterar", "importar"],
    presidencia: ["ver", "incluir", "alterar", "importar"],
    comercial: ["ver", "incluir", "alterar", "importar"],
    financeiro: ["ver"],
    juridico: ["ver"],
  },
  // Patrimônio (CRAC Propriedades e bens): "cadastrar" mexe em imóveis, documentos, bens e locações;
  // "manutencao" abre e conduz ordens de manutenção; "configurar" define a organização e os alertas.
  "pat.patrimonio": {
    admin: ["ver", "cadastrar", "manutencao", "configurar"],
    presidencia: ["ver", "cadastrar", "manutencao", "configurar"],
    administrativo: ["ver", "cadastrar", "manutencao"],
    juridico: ["ver"],
    financeiro: ["ver"],
  },
  // Nutrição: "ver" (cardápios publicados e operação), "cardapio" (fichas e cardápios), "producao" (abastecer a cozinha,
  // requisitar insumos, confirmar o preparo), "individual" (avaliações, planos, hidratação: só profissionais),
  // "dispensar" (suplementação), "estornar" (desfazer uma confirmação), "configurar" (locais e centro de custo).
  "nut.nutricao": {
    admin: ["ver", "cardapio", "producao", "individual", "dispensar", "estornar", "configurar"],
    presidencia: ["ver", "cardapio", "estornar", "configurar"],
    nutricao: ["ver", "cardapio", "producao", "individual", "dispensar", "estornar", "configurar"],
    saude: ["ver", "individual", "dispensar"],
    cozinha: ["ver", "producao"],
  },
  // Futebol: "ver" (elenco e agenda das equipes que acessa), "ver_todas" (todas as equipes; sem isso, só as da
  // comissão em que o usuário está), "cadastrar" (vínculos, promoção, equipes e comissão), "programar" (sessões,
  // jogos e biblioteca de exercícios das equipes visíveis).
  // montagem: estimativa de custo do elenco por posição (valores salariais, sem nomes). O executivo monta; a
  // presidência consulta e recebe o PDF. A comissão técnica não vê valores.
  "fut.futebol": {
    admin: ["ver", "ver_todas", "cadastrar", "programar", "montagem", "ver_montagem"],
    presidencia: ["ver", "ver_todas", "cadastrar", "ver_montagem"],
    executivo: ["ver", "ver_todas", "cadastrar", "programar", "montagem", "ver_montagem"],
    comissao: ["ver", "programar"],
  },
  // Saúde e Fisiologia: "clinico" (acesso clínico às visões individuais da fisiologia), "disponibilidade" (situação esportiva, campos mínimos),
  // "tratamentos" (consulta de condutas e atendimentos, com escopo de equipe para a comissão),
  // "fisiologia" (GPS, acumulado, nota de bem-estar e PSE), "importar" (CSV do Catapult e da planilha de bem-estar),
  // "bem_estar_ver" (consulta das respostas esportivas do questionário), "bem_estar" (registro e detalhes clínicos legados),
  // "maturacao" (avaliar), "materiais"
  // (consumo do DM baixando o estoque). O executivo consulta ainda o módulo DM; a comissão acompanha
  // as equipes em que está (mesma regra do Futebol).
  // Financeiro gerencial: orçamento, fluxo, custos, conciliação e relatórios. Orçar é decisão da presidência;
  // o financeiro concilia o extrato com os lançamentos.
  // Etapa 17: Configurações por operação. O administrador faz tudo; a presidência decide alçadas, cadastros
  // financeiros, temporadas e pendências de definição e consulta auditoria e permissões; o executivo de futebol
  // mantém as temporadas. Usuários, entidades e numeração ficam só com o administrador.
  "cfg.config": {
    admin: ["usuarios", "entidades", "centros", "naturezas", "alcadas", "numeracao", "temporadas", "auditoria", "permissoes", "pendencias"],
    presidencia: ["centros", "naturezas", "alcadas", "temporadas", "auditoria", "permissoes", "pendencias"],
    executivo: ["temporadas"],
  },
  "fin.gerencial": {
    admin: ["ver", "orcar", "conciliar"],
    presidencia: ["ver", "orcar", "conciliar"],
    financeiro: ["ver", "conciliar"],
  },
  "sau.saude": {
    admin: ["clinico", "disponibilidade", "tratamentos", "fisiologia", "bem_estar_ver", "importar", "bem_estar", "maturacao", "materiais"],
    presidencia: ["disponibilidade", "fisiologia", "bem_estar_ver"],
    saude: ["clinico", "disponibilidade", "tratamentos", "fisiologia", "bem_estar_ver", "bem_estar", "maturacao", "materiais"],
    fisiologia: ["disponibilidade", "tratamentos", "fisiologia", "bem_estar_ver", "importar", "bem_estar", "maturacao"],
    executivo: ["disponibilidade", "fisiologia", "bem_estar_ver"],
    comissao: ["disponibilidade", "tratamentos", "fisiologia", "bem_estar_ver"],
  },
  "est.estoque": {
    // receber: entrada de material do pedido; baixar: saída com motivo e destino; estornar: movimentos do próprio estoque.
    admin: ["ver", "movimentar", "entregar", "cadastrar", "receber", "baixar", "estornar", "inventariar", "autorizar"],
    presidencia: ["ver", "movimentar", "entregar", "cadastrar", "receber", "baixar", "estornar", "inventariar", "autorizar"],
    almoxarifado: ["ver", "movimentar", "entregar", "cadastrar", "receber", "baixar", "estornar", "inventariar"],
    compras: ["ver"],
  },
};

export const permite = (perfil: Perfil, recurso: Recurso, acao: Acao) => ACOES[recurso]?.[perfil]?.includes(acao) ?? false;

/** Administrador enxerga todas as entidades; os demais, só as vinculadas ao usuário. */
export const veTodasEntidades = (perfil: Perfil) => perfil === "admin";

/** Módulo de cada tipo de contrato -> quem elabora a minuta (além de jurídico, presidência e administrador). */
const ELABORA: Record<string, Perfil[]> = { comercial: ["comercial"], patrimonio: ["administrativo"], futebol: ["executivo"], administrativo: [] };
export const elaboraTipo = (perfil: Perfil, modulo: string) =>
  perfil === "admin" || perfil === "presidencia" || perfil === "juridico" || (ELABORA[modulo] ?? []).includes(perfil);

/** Matriz completa (para a tela de perfis e permissões e para os testes de acesso). */
export const matrizAcesso = () => ACESSO;
export const matrizAcoes = () => ACOES;
