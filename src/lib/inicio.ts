import { modulosDo } from "./modulos";
import type { Perfil } from "./permissoes";

type Inicio = {
  titulo: string;
  alertas: string[];
  atalhos: string[];
  rotulos?: Record<string, string>;
};

const INICIO: Record<Perfil, Inicio> = {
  vice: {titulo:"Vice-presidência",alertas:[],atalhos:["/rotina"]},
  tesouraria: {titulo:"Tesouraria e conselho",alertas:[],atalhos:["/rotina"]},
  auxiliar: {titulo:"Auxiliar de lançamentos",alertas:[],atalhos:["/rotina"]},
  supervisor: {titulo:"Supervisão de operações",alertas:[],atalhos:["/rotina"]},
  pagamentos: {titulo:"Conferência de pagamentos",alertas:[],atalhos:["/rotina"]},
  fisioterapia:{titulo:"Fisioterapia",alertas:[],atalhos:["/fisioterapia"]},
  admin: {
    titulo: "Administração do portal",
    alertas: ["Configurações", "Compras", "Estoque"],
    atalhos: ["/usuarios", "/configuracoes/permissoes", "/configuracoes/auditoria", "/configuracoes", "/configuracoes/entidades", "/configuracoes/alcadas"],
  },
  presidencia: {
    titulo: "Visão da presidência",
    alertas: ["Compras", "Jurídico", "Financeiro", "Estoque", "Configurações"],
    atalhos: ["/financeiro", "/compras/requisicoes", "/compras/pedidos", "/juridico/minutas", "/futebol/montagem", "/comercial", "/financeiro/orcamento"],
  },
  financeiro: {
    titulo: "Tesouraria e controle financeiro",
    alertas: ["Financeiro", "Jurídico", "Compras"],
    atalhos: ["/financeiro/contas-a-pagar", "/financeiro/contas-a-receber", "/fluxo-de-caixa", "/financeiro/conciliacao", "/financeiro/orcamento", "/lancamentos"],
  },
  executivo: {
    titulo: "Gestão do futebol",
    alertas: ["Operação de partidas", "Futebol", "Saúde", "Compras", "Jurídico"],
    atalhos: ["/futebol/profissional", "/scouting", "/saude/disponibilidade", "/futebol/montagem", "/operacao", "/fisiologia/bem-estar", "/futebol/programacao", "/futebol", "/scouting/monitoramento"],
    rotulos: {
      "/futebol/profissional": "Elenco profissional",
      "/futebol/montagem": "Custos do elenco por posição",
      "/operacao": "Operação de partidas e checklist",
    },
  },
  comissao: {
    titulo: "Central da comissão técnica",
    alertas: ["Futebol", "Saúde", "Fisiologia", "Compras"],
    atalhos: ["/futebol/programacao", "/futebol", "/futebol/treinos", "/saude/tratamentos", "/saude/disponibilidade", "/fisiologia/bem-estar", "/futebol/exercicios", "/futebol/profissional", "/compras/requisicoes"],
  },
  saude: {
    titulo: "Atendimento e recuperação",
    alertas: ["Saúde", "Nutrição", "Fisiologia", "Compras"],
    atalhos: ["/dm", "/saude/disponibilidade", "/dm/materiais", "/fisiologia/bem-estar", "/nutricao/suplementacao"],
  },
  fisiologia: {
    titulo: "Monitoramento da preparação física",
    alertas: ["Fisiologia", "Saúde", "Compras"],
    atalhos: ["/fisiologia/bem-estar", "/fisiologia", "/fisiologia/importar", "/fisiologia/semanal", "/saude/disponibilidade", "/fisiologia/maturacao"],
  },
  compras: {
    titulo: "Requisições, cotações e fornecedores",
    alertas: ["Compras", "Estoque"],
    atalhos: ["/compras/necessidades", "/compras/gestao", "/compras/pedidos", "/compras/pedidos/novo", "/financeiro/parceiros?papel=fornecedor", "/estoque/gestao"],
  },
  almoxarifado: {
    titulo: "Operação do almoxarifado",
    alertas: ["Estoque", "Compras"],
    atalhos: ["/estoque/entrada", "/estoque/gestao", "/estoque/baixa", "/estoque/transferencia", "/estoque/entregas", "/estoque/saldos", "/estoque/movimentos"],
  },
  juridico: {
    titulo: "Minutas e contratos",
    alertas: ["Jurídico", "Patrimônio", "Comercial"],
    atalhos: ["/juridico/minutas", "/juridico/minutas/nova", "/juridico/contratos", "/juridico/contratos?vencendo=1", "/juridico/modelos"],
  },
  administrativo: {
    titulo: "Imóveis e serviços do clube",
    alertas: ["Patrimônio", "Jurídico", "Compras"],
    atalhos: ["/patrimonio/manutencoes", "/patrimonio/imoveis", "/patrimonio/documentos", "/patrimonio/locacoes", "/patrimonio/manutencoes/nova", "/compras/requisicoes/nova"],
  },
  comercial: {
    titulo: "Patrocínios e relacionamento",
    alertas: ["Comercial", "Jurídico"],
    atalhos: ["/comercial/funil", "/comercial/oportunidades/nova", "/comercial", "/juridico/contratos?tipo=patrocinio", "/juridico/minutas/nova", "/comercial/importar"],
  },
  nutricao: {
    titulo: "Nutrição dos atletas",
    alertas: ["Nutrição", "Compras"],
    atalhos: ["/nutricao/cardapios", "/nutricao/atletas", "/nutricao/suplementacao", "/nutricao/fichas", "/nutricao/cozinha", "/compras/requisicoes/nova"],
  },
  cozinha: {
    titulo: "Produção e abastecimento do refeitório",
    alertas: ["Nutrição", "Compras"],
    atalhos: ["/nutricao/cozinha", "/nutricao/cardapios", "/compras/requisicoes/nova", "/compras/requisicoes"],
  },
};

/** A seleção editorial usa as mesmas permissões das telas do menu. */
export function inicioPorPerfil(perfil: Perfil, temProfissional: boolean) {
  const config = INICIO[perfil];
  const telas = new Map(modulosDo(perfil).filter((m) => !m.implantacao).flatMap((m) =>
    m.grupos.flatMap((g) => g.telas.filter((t) => !t.breve).map((t) => [t.href, t] as const)),
  ));
  const extras = ["/operacao", "/financeiro/executivo", "/aprovacoes", "/rh", "/rh/alojamento", "/comercial/comunicacao", "/inteligencia", "/relatorios/consolidado"].filter(href => telas.has(href));
  const atalhos = [...new Set([...config.atalhos, ...extras])].flatMap((href) => {
    const tela = telas.get(href);
    if (!tela || (!temProfissional && (href === "/futebol" || href === "/futebol/profissional"))) return [];
    const label = config.rotulos?.[href] ?? (href === "/financeiro" ? "Painel financeiro" : tela.label);
    return [{ ...tela, label }];
  });
  return { titulo: config.titulo, areasDeAlerta: config.alertas, atalhos };
}
