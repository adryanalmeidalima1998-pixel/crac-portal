import { restritos, permite, podeArea, type Acao, type Area, type Perfil, type Recurso } from "./permissoes";
import { podeCentral } from "./central-decisoes";
import { podeOperacao } from "./operacao-jogos";

/**
 * Mapa de módulos do portal (tela inicial, seletor do cabeçalho, menu lateral e busca).
 * Cada tela diz a que área pertence e, se for o caso, o nível ou a ação exigidos.
 * As telas também validam o acesso no servidor: este mapa só decide o que aparece.
 */
export type IconeTela =
  | "painel" | "indicadores" | "relatorios" | "pagar" | "receber" | "parceiros" | "fluxo" | "lancamentos" | "orcamento"
  | "planilha" | "importar" | "importacoes" | "cadastros" | "usuarios" | "entidades" | "centros" | "naturezas" | "pendencias"
  | "elenco" | "dm" | "nutricao" | "agenda" | "central" | "ligas" | "ranking" | "busca" | "jovens" | "datalab" | "evolucao"
  | "comparar" | "jogos" | "mapa" | "radar" | "listas" | "shadow" | "carteira" | "pareceres" | "monitoramento"
  | "compras" | "estoque" | "juridico" | "comercial" | "patrimonio" | "rh" | "obras" | "gps" | "bemestar" | "grafico";

export type Tela = {
  href: string;
  label: string;
  icone: IconeTela;
  exato?: boolean;
  /** Exige nível de edição na área do módulo. */
  editar?: boolean;
  /** Exige uma ação específica (perfil x recurso x ação). */
  acao?: { recurso: Recurso; acao: Acao };
  /** Só para estes perfis. */
  perfis?: Perfil[];
  /** Planejada, ainda não construída: aparece como "em implantação". */
  breve?: boolean;
  /** Área própria da tela, quando difere da do módulo (ex.: Nutrição dentro de Saúde e Performance). */
  area?: Area;
  /** A tela vale pela ação (acao), sem exigir a área do módulo (Configurações por responsável autorizado). */
  semArea?: boolean;
};
export type GrupoTelas = { label: string; telas: Tela[] };
export type Modulo = {
  id: string;
  nome: string;
  descricao: string;
  area: Area;
  icone: IconeTela;
  /** Endereço da página inicial do módulo. */
  inicio: string;
  /** Prefixos de rota que pertencem ao módulo (para saber qual menu mostrar). */
  rotas: string[];
  grupos: GrupoTelas[];
  /** Módulo ainda em implantação. */
  implantacao?: boolean;
  /** Também aparece para quem acessa só a área de alguma tela dele (ex.: a cozinha entra em Saúde pela Nutrição). */
  entraPelasTelas?: boolean;
};

export const MODULOS: Modulo[] = [
  {
    id: "financeiro", nome: "Financeiro", descricao: "Contas a pagar e a receber, caixa, folha e orçamento", area: "financeiro", icone: "painel",
    inicio: "/financeiro",
    rotas: ["/goiano","/financeiro", "/indicadores", "/folha", "/planejamento", "/relatorios", "/contas-a-pagar", "/contas-a-receber", "/lancamentos", "/fluxo-de-caixa", "/importar", "/importacoes", "/planilha"],
    grupos: [
      { label: "Visão geral", telas: [
        { href: "/financeiro", label: "Painel", icone: "painel", exato: true },
        { href: "/financeiro/executivo", label: "Gestão financeira executiva", icone: "indicadores", acao: { recurso: "fin.gerencial", acao: "ver" } },
        { href: "/indicadores", label: "Indicadores", icone: "indicadores" },
        { href: "/relatorios", label: "Relatórios", icone: "relatorios" },
      ] },
      { label: "Contas", telas: [
        {href:"/financeiro/contas",label:"Contas bancárias",icone:"receber",acao:{recurso:"fin.gerencial",acao:"ver"}},
        {href:"/financeiro/fontes",label:"Fontes e termos de fomento",icone:"orcamento",acao:{recurso:"fin.gerencial",acao:"ver"}},
        {href:"/financeiro/fiscal",label:"Central fiscal",icone:"pagar",perfis:["admin","financeiro"]},
        { href: "/financeiro/contas-a-pagar", label: "Contas a pagar", icone: "pagar" },
        { href: "/financeiro/contas-a-receber", label: "Contas a receber", icone: "receber" },
        { href: "/financeiro/parceiros", label: "Parceiros", icone: "parceiros", acao: { recurso: "cad.parceiros", acao: "ver" } },
      ] },
      { label: "Caixa e orçamento", telas: [
        { href: "/fluxo-de-caixa", label: "Fluxo de caixa", icone: "fluxo", acao: { recurso: "fin.gerencial", acao: "ver" } },
        { href: "/lancamentos", label: "Lançamentos", icone: "lancamentos" },
        { href:"/goiano",label:"Orçamento do Goiano 2027",icone:"orcamento",perfis:["admin","presidencia","financeiro"] },
        { href: "/financeiro/orcamento", label: "Orçamento por centro", icone: "orcamento", acao: { recurso: "fin.gerencial", acao: "ver" } },
        {href:"/processos?tipo=prestacao",label:"Prestação por parcela",icone:"relatorios"},
        {href:"/processos?tipo=regularidade",label:"Regularidade fiscal",icone:"cadastros"},
        {href:"/processos?tipo=envelope",label:"Limites de elenco",icone:"orcamento",perfis:["financeiro","presidencia"]},
        { href: "/financeiro/tesouraria", label: "Tesouraria", icone: "lancamentos", perfis: ["admin","presidencia","financeiro"] },
        { href: "/processos?tipo=reembolso", label: "Reembolso excepcional", icone: "pagar" },
        { href: "/processos?tipo=urgencia", label: "Urgência operacional", icone: "pagar", perfis:["presidencia"] },
        { href: "/financeiro/conciliacao", label: "Conciliação bancária", icone: "lancamentos", acao: { recurso: "fin.gerencial", acao: "ver" } },
        { href: "/planejamento", label: "Planejamento da planilha", icone: "orcamento" },
      ] },
      { label: "Pessoal e custos", telas: [
        { href: "/folha", label: "Folha", icone: "planilha" },
        { href: "/financeiro/custos", label: "Custos por centro", icone: "indicadores", acao: { recurso: "fin.gerencial", acao: "ver" } },
      ] },
      { label: "Planilhas (carga inicial)", telas: [
        { href: "/contas-a-pagar", label: "Previstos a pagar", icone: "pagar" },
        { href: "/contas-a-receber", label: "Previstos a receber", icone: "receber" },
        { href: "/importar", label: "Importar planilha", icone: "importar", editar: true },
        { href: "/importacoes", label: "Importações", icone: "importacoes", editar: true },
        { href: "/planilha", label: "Planilha original", icone: "cadastros", editar: true },
      ] },
    ],
  },
  {
    id: "compras", nome: "Compras", descricao: "Requisições, aprovações, pedidos de compra, cotações e fornecedores", area: "compras", icone: "compras",
    inicio: "/compras/requisicoes", rotas: ["/compras"],
    grupos: [
      { label: "Requisições", telas: [
        { href: "/compras/requisicoes", label: "Requisições de compra", icone: "lancamentos" },
        { href: "/compras/requisicoes/nova", label: "Nova requisição", icone: "importar", acao: { recurso: "cmp.requisicoes", acao: "solicitar" } },
      ] },
      { label: "Equipe de Compras", telas: [
        {href:"/compras/politicas",label:"Políticas e DDL",icone:"lancamentos",acao:{recurso:"cmp.pedidos",acao:"ver_todas"}},
        { href: "/compras/gestao", label: "Painel e cotações", icone: "indicadores", acao: { recurso: "cmp.pedidos", acao: "ver_todas" } },
        { href: "/compras/necessidades", label: "Necessidades de compra", icone: "pagar", acao: { recurso: "cmp.pedidos", acao: "incluir" } },
        { href: "/compras/pedidos/novo", label: "Criar pedido de requisição", icone: "importar", acao: { recurso: "cmp.pedidos", acao: "incluir" } },
        { href: "/compras/pedidos", label: "Pedidos de compra", icone: "lancamentos", acao: { recurso: "cmp.pedidos", acao: "ver_todas" } },
        { href: "/compras/pedidos?escopo=aprovar", label: "Pedidos para aprovar", icone: "lancamentos", perfis: ["executivo"] },
        { href: "/financeiro/parceiros?papel=fornecedor", label: "Fornecedores", icone: "parceiros", acao: { recurso: "cad.parceiros", acao: "ver" } },
        { href: "/compras/fornecedores", label: "Habilitação", icone: "parceiros", perfis: ["admin","compras","presidencia"] },
      ] },
    ],
  },
  {
    id: "estoque", nome: "Estoque", descricao: "Entradas, baixas, saldos por item e local, entregas e movimentações", area: "estoque", icone: "estoque",
    inicio: "/estoque/saldos", rotas: ["/estoque"],
    grupos: [
      { label: "Operação", telas: [
        { href: "/estoque/entrada", label: "Registrar entrada", icone: "importar", acao: { recurso: "est.estoque", acao: "movimentar" } },
        { href: "/estoque/baixa", label: "Dar baixa", icone: "pagar", acao: { recurso: "est.estoque", acao: "baixar" } },
        { href: "/estoque/transferencia", label: "Transferir entre locais", icone: "fluxo", acao: { recurso: "est.estoque", acao: "movimentar" } },
        { href: "/estoque/entregas", label: "Entregas a confirmar", icone: "receber", acao: { recurso: "est.estoque", acao: "ver" } },
      ] },
      { label: "Consulta", telas: [
        { href: "/estoque/saldos", label: "Saldos por item e local", icone: "planilha", acao: { recurso: "est.estoque", acao: "ver" } },
        { href: "/estoque/movimentos", label: "Movimentações", icone: "importacoes", acao: { recurso: "est.estoque", acao: "ver" } },
        { href: "/estoque/itens", label: "Itens (cadastro)", icone: "cadastros", acao: { recurso: "est.estoque", acao: "ver" } },
        { href: "/estoque/gestao", label: "Inventários, kits e reposição", icone: "listas", acao: { recurso: "est.estoque", acao: "ver" } },
      ] },
    ],
  },
  {
    id: "juridico", nome: "Jurídico e Contratos", descricao: "Modelos, minutas, contratos vigentes e vencimentos", area: "juridico", icone: "juridico",
    inicio: "/juridico/contratos", rotas: ["/juridico"],
    grupos: [{ label: "Contratos", telas: [
      { href: "/juridico/minutas", label: "Minutas", icone: "pareceres" },
      { href: "/juridico/minutas/nova", label: "Gerar minuta", icone: "importar", perfis: ["admin", "presidencia", "juridico", "comercial", "executivo", "administrativo"] },
      { href: "/juridico/contratos", label: "Contratos", icone: "listas" },
      { href: "/juridico/contratos?vencendo=1", label: "Vencimentos (60 dias)", icone: "agenda" },
      { href: "/juridico/modelos", label: "Modelos de Word", icone: "cadastros", perfis: ["admin", "presidencia", "juridico"] },
      { href: "/juridico/tipos", label: "Tipos e regras financeiras", icone: "orcamento", perfis: ["admin", "presidencia"] },
    ] }],
  },
  {
    id: "comercial", nome: "Comercial", descricao: "Funil de patrocínios, planilha comercial, contratos e contrapartidas", area: "comercial", icone: "comercial",
    inicio: "/comercial", rotas: ["/comercial"],
    grupos: [
      { label: "Comercial", telas: [
        { href: "/comercial", label: "Painel comercial", icone: "painel", exato: true, acao: { recurso: "com.crm", acao: "ver" } },
        { href: "/comercial/propriedades", label: "Propriedades e CRAC TV", icone:"comercial", perfis:["admin","presidencia","financeiro","comercial"] },
        { href: "/comercial/funil", label: "Funil comercial", icone: "evolucao", acao: { recurso: "com.crm", acao: "ver" } },
        { href: "/comercial/oportunidades/nova", label: "Nova oportunidade", icone: "importar", acao: { recurso: "com.crm", acao: "incluir" } },
        { href: "/juridico/contratos?tipo=patrocinio", label: "Contratos de patrocínio", icone: "carteira" },
      ] },
      {label:"Relacionamento",telas:[
       {href:"/processos?tipo=pacote",label:"Pacotes comerciais",icone:"carteira",perfis:["comercial","presidencia","financeiro"]},
       {href:"/processos?tipo=permuta",label:"Permutas e entregas",icone:"estoque",perfis:["comercial","presidencia","financeiro"]}]},
      { label: "Planilha comercial", telas: [
        { href: "/comercial/importar", label: "Importar planilha", icone: "planilha", acao: { recurso: "com.crm", acao: "importar" } },
        { href: "/comercial/importacoes", label: "Lotes importados", icone: "importacoes", acao: { recurso: "com.crm", acao: "ver" } },
      ] },
      { label: "Em implantação", telas: [
        { href: "#socio", label: "Sócio torcedor", icone: "jovens", breve: true },
        { href: "#bilheteria", label: "Bilheteria", icone: "jogos", breve: true },
      ] },
    ],
  },
  {
    id: "patrimonio", nome: "Patrimônio", descricao: "CRAC Propriedades: imóveis, locações, documentos e manutenção; bens móveis", area: "patrimonio", icone: "patrimonio",
    inicio: "/patrimonio", rotas: ["/patrimonio"],
    grupos: [
      { label: "CRAC Propriedades", telas: [
        { href: "/patrimonio", label: "Painel", icone: "painel", exato: true, acao: { recurso: "pat.patrimonio", acao: "ver" } },
        { href: "/patrimonio/imoveis", label: "Imóveis e espaços", icone: "obras", acao: { recurso: "pat.patrimonio", acao: "ver" } },
        { href: "/patrimonio/locacoes", label: "Locações", icone: "listas", acao: { recurso: "pat.patrimonio", acao: "ver" } },
        { href: "/patrimonio/documentos", label: "Documentos e vencimentos", icone: "agenda", acao: { recurso: "pat.patrimonio", acao: "ver" } },
      ] },
      { label: "Manutenção", telas: [
        { href: "/patrimonio/manutencoes", label: "Ordens de manutenção", icone: "monitoramento", acao: { recurso: "pat.patrimonio", acao: "ver" } },
        { href: "/patrimonio/manutencoes/nova", label: "Abrir ordem", icone: "importar", acao: { recurso: "pat.patrimonio", acao: "manutencao" } },
      ] },
      { label: "Bens", telas: [
        {href:"/processos?tipo=guarda",label:"Guarda e devolução",icone:"patrimonio",perfis:["administrativo","admin","presidencia"]},
        { href: "/patrimonio/bens", label: "Bens móveis", icone: "cadastros", acao: { recurso: "pat.patrimonio", acao: "ver" } },
        { href: "/patrimonio/bens/novo", label: "Cadastrar bem", icone: "importar", acao: { recurso: "pat.patrimonio", acao: "cadastrar" } },
      ] },
      { label: "Configuração", telas: [
        { href: "/patrimonio/configuracao", label: "Organização e alertas", icone: "pendencias", acao: { recurso: "pat.patrimonio", acao: "ver" } },
      ] },
    ],
  },
  {
    id: "futebol", nome: "Futebol", descricao: "Elenco profissional e de base, agenda, microciclo, treinos, jogos e comissão técnica", area: "elenco", icone: "elenco",
    inicio: "/futebol", rotas: ["/elenco", "/futebol"],
    grupos: [
      { label: "Elenco", telas: [
        { href: "/futebol/profissional", label: "Profissional", icone: "elenco", acao: { recurso: "fut.futebol", acao: "ver" } },
        { href: "/futebol/base", label: "Base", icone: "jovens", acao: { recurso: "fut.futebol", acao: "ver" } },
        { href: "/elenco", label: "Cadastro do elenco", icone: "cadastros", editar: true, exato: true },
        { href: "/elenco/fotos", label: "Fotos do elenco", icone: "elenco", editar: true },
      ] },
      { label: "Programação", telas: [
        { href: "/futebol/programacao", label: "Programação semanal", icone: "agenda", exato: true },
        { href: "/futebol", label: "Agenda e microciclo", icone: "agenda", exato: true, acao: { recurso: "fut.futebol", acao: "ver" } },
        { href: "/futebol/treinos", label: "Treinos e jogos", icone: "jogos", acao: { recurso: "fut.futebol", acao: "ver" } },
        { href: "/futebol/exercicios", label: "Biblioteca de exercícios", icone: "listas", acao: { recurso: "fut.futebol", acao: "ver" } },
      ] },
      { label: "Gestão", telas: [
        {href:"/processos?tipo=cenario",label:"Vagas por posição",icone:"elenco",perfis:["presidencia","executivo"]},
        {href:"/processos?tipo=selecao",label:"Comparar candidatos",icone:"busca",perfis:["presidencia","executivo"]},
        {href:"/processos?tipo=proposta",label:"Propostas de atletas",icone:"carteira",perfis:["presidencia","executivo"]},
        { href: "/futebol/montagem", label: "Montagem do elenco", icone: "orcamento", acao: { recurso: "fut.futebol", acao: "ver_montagem" } },
        { href: "/futebol/equipes", label: "Equipes e comissão", icone: "usuarios", acao: { recurso: "fut.futebol", acao: "cadastrar" } },
        { href: "/juridico/contratos?tipo=imagem_atleta", label: "Contratos de imagem", icone: "pareceres", area: "juridico" },
      ] },
    ],
  },
  {
    id: "saude", nome: "Saúde e Performance", descricao: "Departamento médico, disponibilidade, fisiologia, nutrição, cozinha e refeitório", area: "dm", icone: "dm", entraPelasTelas: true,
    inicio: "/dm", rotas: ["/dm", "/saude", "/nutricao", "/fisiologia"],
    grupos: [
      { label: "Saúde", telas: [
        { href: "/dm", label: "Departamento médico", icone: "dm", area: "dm", exato: true },
        { href: "/dm/materiais", label: "Materiais do DM", icone: "estoque", area: "dm", acao: { recurso: "sau.saude", acao: "materiais" } },
        { href: "/saude/disponibilidade", label: "Disponibilidade", icone: "elenco", area: "fisiologia", acao: { recurso: "sau.saude", acao: "disponibilidade" } },
        { href: "/saude/tratamentos", label: "Departamento médico (consulta)", icone: "dm", area: "fisiologia", acao: { recurso: "sau.saude", acao: "tratamentos" } },
      ] },
      { label: "Fisiologia", telas: [
        { href: "/fisiologia", label: "Painel e sessões", icone: "gps", area: "fisiologia", exato: true, acao: { recurso: "sau.saude", acao: "fisiologia" } },
        { href: "/fisiologia/importar", label: "Importar GPS (Catapult)", icone: "importar", area: "fisiologia", acao: { recurso: "sau.saude", acao: "importar" } },
        { href: "/fisiologia/semanal", label: "Acumulado semanal", icone: "evolucao", area: "fisiologia", acao: { recurso: "sau.saude", acao: "fisiologia" } },
        { href: "/fisiologia/bem-estar", label: "Bem-estar e PSE", icone: "bemestar", area: "fisiologia", acao: { recurso: "sau.saude", acao: "fisiologia" } },
        { href: "/fisiologia/maturacao", label: "Maturação (PVC)", icone: "grafico", area: "fisiologia", acao: { recurso: "sau.saude", acao: "fisiologia" } },
      ] },
      { label: "Nutrição", telas: [
        { href: "/nutricao/cardapios", label: "Cardápios", icone: "agenda", area: "nutricao", acao: { recurso: "nut.nutricao", acao: "ver" } },
        { href:"/processos?tipo=insumos",label:"Previsão de insumos",icone:"listas",area:"nutricao",perfis:["nutricao","cozinha"] },
        { href: "/nutricao/fichas", label: "Fichas de preparo", icone: "listas", area: "nutricao", acao: { recurso: "nut.nutricao", acao: "cardapio" } },
        { href: "/nutricao/atletas", label: "Acompanhamento nutricional", icone: "evolucao", area: "nutricao", acao: { recurso: "nut.nutricao", acao: "individual" } },
        { href: "/nutricao/suplementacao", label: "Suplementação", icone: "nutricao", area: "nutricao", acao: { recurso: "nut.nutricao", acao: "dispensar" } },
      ] },
      { label: "Cozinha e Refeitório", telas: [
        { href: "/nutricao/cozinha", label: "Operação do dia", icone: "nutricao", area: "nutricao", acao: { recurso: "nut.nutricao", acao: "ver" } },
        { href: "/nutricao/configuracao", label: "Locais e centro de custo", icone: "pendencias", area: "nutricao", acao: { recurso: "nut.nutricao", acao: "configurar" } },
      ] },
    ],
  },
  {
    id: "scouting", nome: "Scouting e Mercado", descricao: "Base de ligas, rankings, comparação e acompanhamento", area: "scouting", icone: "central",
    inicio: "/scouting", rotas: ["/scouting", "/scouting-relatorio"],
    grupos: [
      { label: "Visão geral", telas: [{ href: "/scouting", label: "Central de scouting", icone: "central", exato: true }] },
      { label:"Necessidades",telas:[{href:"/processos?tipo=selecao",label:"Alternativas por vaga",icone:"listas",perfis:["executivo","presidencia"]}]},
      { label: "Base de dados", telas: [
        { href: "/scouting/ligas", label: "Ligas e rankings", icone: "ligas" },
        { href: "/scouting/ranking-perfis", label: "Ranking por perfil", icone: "ranking" },
        { href: "/scouting/busca", label: "Busca avançada", icone: "busca" },
        { href: "/scouting/jovens", label: "Jovens Sub-20", icone: "jovens" },
        { href: "/scouting/data-lab", label: "Data Lab", icone: "datalab" },
        { href: "/scouting/evolucao", label: "Evolução", icone: "evolucao" },
        { href: "/scouting/mapa", label: "Mapa de perfis (ML)", icone: "mapa" },
        { href: "/scouting/base-radar", label: "Base Radar", icone: "radar" },
      ] },
      { label: "Análise", telas: [
        { href: "/scouting/comparar", label: "Comparar atletas", icone: "comparar" },
        { href: "/scouting/comparacao", label: "Comparação por jogos", icone: "jogos" },
      ] },
      { label: "Trabalho do departamento", telas: [
        { href: "/scouting/monitoramento", label: "Monitoramento", icone: "monitoramento" },
        { href: "/scouting/carteira", label: "Carteira e alvos", icone: "carteira" },
        { href: "/scouting/listas-preferenciais", label: "Listas preferenciais", icone: "listas" },
        { href: "/scouting/times-shadow", label: "Times Shadow", icone: "shadow" },
        { href: "/scouting/pareceres", label: "Pareceres", icone: "pareceres" },
        { href: "/scouting/relatorios", label: "Relatórios de jogadores", icone: "relatorios" },
        { href: "/scouting/importacoes", label: "Importar base Wyscout", icone: "importar", perfis: ["admin", "presidencia"] },
      ] },
    ],
  },
  {
    id: "rh", nome: "Administrativo e RH", descricao: "Colaboradores, documentos e alojamento", area: "rh", icone: "rh",
    inicio: "/rh", rotas: ["/rh"],
    grupos: [{ label: "Administrativo", telas: [
      { href: "/rh", label: "Colaboradores, documentos e escalas", icone: "usuarios", exato: true },
      { href: "/rh/alojamento", label: "Alojamento", icone: "patrimonio" },
    ] }],
  },
  {
    id: "configuracoes", nome: "Configurações", descricao: "Usuários, permissões, cadastros, alçadas, numeração, temporadas e auditoria", area: "usuarios", icone: "cadastros", entraPelasTelas: true,
    inicio: "/configuracoes", rotas: ["/configuracoes", "/usuarios"],
    grupos: [
      { label: "Acesso", telas: [
        { href: "/configuracoes", label: "Pendências de definição", icone: "pendencias", exato: true, semArea: true, acao: { recurso: "cfg.config", acao: "pendencias" } },
        { href: "/usuarios", label: "Usuários", icone: "usuarios", semArea: true, acao: { recurso: "cfg.config", acao: "usuarios" } },
        { href: "/configuracoes/permissoes", label: "Perfis e permissões", icone: "usuarios", semArea: true, acao: { recurso: "cfg.config", acao: "permissoes" } },
        { href: "/configuracoes/auditoria", label: "Auditoria", icone: "listas", semArea: true, acao: { recurso: "cfg.config", acao: "auditoria" } },
      ] },
      { label: "Cadastros", telas: [
        { href: "/configuracoes/entidades", label: "Entidades", icone: "entidades", semArea: true, acao: { recurso: "cfg.config", acao: "entidades" } },
        { href: "/configuracoes/centros-de-custo", label: "Centros de custo", icone: "centros", semArea: true, acao: { recurso: "cfg.config", acao: "centros" } },
        { href: "/configuracoes/naturezas", label: "Naturezas financeiras", icone: "naturezas", semArea: true, acao: { recurso: "cfg.config", acao: "naturezas" } },
        { href: "/configuracoes/temporadas", label: "Temporadas", icone: "agenda", semArea: true, acao: { recurso: "cfg.config", acao: "temporadas" } },
      ] },
      { label: "Regras", telas: [
        { href: "/configuracoes/alcadas", label: "Alçadas e regras de compras", icone: "orcamento", semArea: true, acao: { recurso: "cfg.config", acao: "alcadas" } },
        { href: "/configuracoes/numeracao", label: "Numeração de documentos", icone: "lancamentos", semArea: true, acao: { recurso: "cfg.config", acao: "numeracao" } },
      ] },
    ],
  },
];

const telaVisivel = (perfil: Perfil, m: Modulo, t: Tela) =>
  (t.semArea && t.acao ? true : podeArea(perfil, t.area ?? m.area)) &&
  (!t.editar || podeArea(perfil, t.area ?? m.area, "editar")) &&
  (!t.acao || permite(perfil, t.acao.recurso, t.acao.acao)) &&
  (!t.perfis || t.perfis.includes(perfil));

/** Módulos e telas que o perfil enxerga (o resto não aparece em lugar nenhum). */
export function modulosDo(perfil: Perfil): Modulo[] {
  if(restritos.includes(perfil))return [{id:"rotina",nome:"Rotina",area:"rh",icone:"agenda",descricao:"Protocolos da equipe",inicio:"/rotina",rotas:["/rotina"],grupos:[{label:"Rotina",telas:[{href:"/rotina",label:"Minha rotina",icone:"agenda"}]}]}];
  if(perfil==="fisioterapia")return [{id:"fisioterapia",nome:"Fisioterapia",area:"dm",icone:"dm",descricao:"Atendimentos da equipe",inicio:"/fisioterapia",rotas:["/fisioterapia"],grupos:[{label:"Fisioterapia",telas:[{href:"/fisioterapia",label:"Registrar atendimento",icone:"dm"}]}]}];
  const extras: Modulo[] = [{id:"inteligencia",nome:"Inteligência e relatórios",descricao:"Consultas e indicadores autorizados",area:"financeiro",icone:"datalab",inicio:"/inteligencia",rotas:["/inteligencia","/relatorios/consolidado"],grupos:[{label:"Inteligência",telas:[{href:"/inteligencia",label:"Assistente CRAC",icone:"datalab"},{href:"/relatorios/consolidado",label:"Relatórios consolidados",icone:"relatorios"}]}]}];
  for(const [id,nome,href] of [["marketing","Marketing","/marketing"],["crac-tv","CRAC TV","/crac-tv"],["store","CRAC Store","/store"]]){
    const autorizado=id==="store"?["comercial","financeiro","presidencia"]:["admin","comercial","presidencia"];
    if(!autorizado.includes(perfil))continue;
    const telas:Tela[]=[{href,label:nome,icone:"agenda"}];
    if(id==="marketing")telas.push({href:"/comercial/comunicacao",label:"Calendário e aprovações",icone:"agenda"});
    if(id!=="store"&&perfil!=="admin")telas.push({href:"/processos?tipo=imprensa",label:"Ficha de imprensa",icone:"elenco"});
    extras.push({id,nome,descricao:id==="store"?"Lotes da loja e bilheteria":"Calendário e conteúdos",area:"comercial",icone:id==="store"?"compras":"agenda",inicio:href,rotas:id==="marketing"?[href,"/comercial/comunicacao"]:[href],grupos:[{label:nome,telas}]});
  }
  if (perfil==="admin") extras[0].grupos.push({label:"Administração",telas:[{href:"/inteligencia/aprendizado",label:"Aprendizado do Assistente",icone:"datalab"}]});
  if (!podeArea(perfil,"elenco")) extras.push({id:"programacao",nome:"Programação semanal",descricao:"Horários e rotina do futebol profissional",area:"elenco",icone:"agenda",inicio:"/futebol/programacao",rotas:["/futebol/programacao"],grupos:[{label:"Futebol profissional",telas:[{href:"/futebol/programacao",label:"Programação semanal",icone:"agenda",exato:true}]}]});
  if (podeCentral(perfil)) extras.push({id:"aprovacoes",nome:"Central de decisões",descricao:"Aprovações e histórico",area:"financeiro",icone:"pendencias",inicio:"/aprovacoes",rotas:["/aprovacoes"],grupos:[{label:"Governança",telas:[{href:"/aprovacoes",label:"Fila de aprovação",icone:"pendencias",exato:true},{href:"/aprovacoes?aba=configuracao",label:"Definições do clube",icone:"cadastros"},{href:"/aprovacoes?aba=historico",label:"Histórico de decisões",icone:"relatorios"}]}]});
  if (podeOperacao(perfil)) extras.push({id:"operacao",nome:"Operação de partidas",descricao:"Checklist operacional do profissional",area:"elenco",icone:"agenda",inicio:"/operacao",rotas:["/operacao"],grupos:[{label:"Operação",telas:[{href:"/operacao",label:"Jogos e checklists",icone:"agenda"}]}]});
  // O módulo aparece para quem acessa a área dele ou a área de alguma tela dele (ex.: a cozinha entra em
  // Saúde e Performance só pela Nutrição, sem ver o departamento médico). O início vira a primeira tela visível.
  return [...extras, ...MODULOS.filter((m) => podeArea(perfil, m.area) || (m.entraPelasTelas && m.grupos.some((g) => g.telas.some((t) => (t.area && podeArea(perfil, t.area)) || (t.semArea && telaVisivel(perfil, m, t))))))
    .map((m) => {
      const grupos = m.grupos.map((g) => ({ ...g, telas: g.telas.filter((t) => telaVisivel(perfil, m, t)) })).filter((g) => g.telas.length);
      const inicio = podeArea(perfil, m.area) ? m.inicio : grupos[0]?.telas.find((t) => !t.breve)?.href ?? m.inicio;
      return { ...m, inicio, grupos };
    })
    .filter((m) => m.grupos.length || podeArea(perfil, m.area))];
}

/** Módulo dono de uma rota (prefixo mais longo vence). */
export function moduloDaRota(mods: Modulo[], path: string): Modulo | null {
  let melhor: { m: Modulo; n: number } | null = null;
  for (const m of mods)
    for (const r of m.rotas)
      if ((path === r || path.startsWith(r + "/")) && (!melhor || r.length > melhor.n)) melhor = { m, n: r.length };
  return melhor?.m ?? null;
}
